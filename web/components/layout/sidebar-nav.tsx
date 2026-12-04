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
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";
import { BETA_LABEL, BETA_NOTE, isBetaSection } from "@/lib/wip";
import { cn } from "@/lib/utils";

/**
 * Навигация по разделам (R6, блок B). Порядок и названия — из раскладки пользователя
 * (lib/nav-layout, по умолчанию lib/nav.ts); группы уже отфильтрованы по роли вызывающим кодом.
 * Пункт: высота 34 px, иконка 18 px, название с truncate, справа индикатор; активный — фон
 * accent-soft, полоса 3 px токеном primary слева (смещение −10 px), иконка primary, вес 600.
 * Индикаторы считаются из данных (useNavIndicators): «Диалоги» и «Документы» — пилюля
 * (min 20 px, bg primary, текст on-primary, 12 px/600), «Задачи» — «N просроч.» цветом
 * critical-text без заливки. Нулевое значение скрыто, больше 99 — «99+» (formatNavCount).
 * Подпункты под активными «Диалогами»: «Требуют человека» и «Без ответа» (счётчик критическим
 * текстом); строка «Мои» не показывается — поля назначения в данных нет (честно, блок A).
 * В свёрнутом виде остаются иконки с подсказками; индикатор — точка 8 px на иконке
 * (primary; critical — для эскалаций и просрочек). Режим редактирования меню — NavEditor.
 */
export function SidebarNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const navEditing = useUi((s) => s.navEditing);
  const auth = useAuthStatus();
  const role = auth.data?.user?.role ?? "admin";
  const { groups: allGroups } = useNavLayout();
  const indicators = useNavIndicators();

  // Роль: разделы настройки («Интеграции», «Настройки») наблюдателю не отдаются (блок A,
  // sectionAllowedForRole) — здесь они и из меню убираются, и данных для их индикаторов нет.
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
        <div key={group.id} className="mb-3">
          <div className={cn("section-label truncate px-3 pb-1.5 pt-2", collapsed && "sr-only")} title={group.label}>{group.label}</div>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = pathname === `/${item.id}` || pathname.startsWith(`/${item.id}/`);
              const Icon = item.icon;
              const dialogsNew = item.id === "dialogs" ? formatNavCount(indicators.dialogs.new) : null;
              const docsPending = item.id === "docs" ? formatNavCount(indicators.docs.pending) : null;
              const tasksOverdue = item.id === "tasks" ? formatNavCount(indicators.tasks.overdue) : null;
              const pill = dialogsNew ?? docsPending;
              // Свёрнутый режим: одна точка на иконке; критические (эскалации, просрочки) — critical.
              const dotCritical =
                (item.id === "dialogs" && (indicators.dialogs.needHuman ?? 0) > 0) ||
                (item.id === "tasks" && (indicators.tasks.overdue ?? 0) > 0);
              const dot = collapsed && pill !== null ? dotCritical ? "critical" : "primary" : null;
              // Доступное имя ссылки — из содержимого («Диалоги 3»): видимый текст входит в имя без
              // искажений, правило axe label-content-name-mismatch соблюдается. Явный aria-label
              // вида «Диалоги, 3 новых» правило нарушает (textContent склеивается без пробела).
              const hasCount = dialogsNew !== null || docsPending !== null || tasksOverdue !== null;
              return (
                <li key={item.id}>
                  <Link
                    href={`/${item.id}`}
                    aria-current={active ? "page" : undefined}
                    title={item.label}
                    onClick={onNavigate}
                    className={cn(
                      "transition-ui relative flex h-[34px] items-center gap-3 rounded-sm px-3 text-[13.5px] text-muted-foreground hover:bg-muted hover:text-foreground",
                      "aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-foreground",
                      "aria-[current=page]:before:absolute aria-[current=page]:before:inset-y-1 aria-[current=page]:before:-left-2.5 aria-[current=page]:before:w-[3px] aria-[current=page]:before:bg-primary",
                      collapsed && "justify-center px-0"
                    )}
                    data-testid="nav-item"
                    data-nav-id={item.id}
                  >
                    <span className="relative shrink-0">
                      <Icon className={cn("size-[18px]", active && "text-primary")} aria-hidden />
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
                    {pill ? (
                      <span
                        className="ml-auto inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-chip bg-primary px-1.5 text-xs font-semibold text-on-primary"
                        aria-hidden
                        data-testid="nav-pill"
                        data-nav-id={item.id}
                      >
                        {pill}
                      </span>
                    ) : null}
                    {tasksOverdue ? (
                      <span
                        className="ml-auto shrink-0 text-[13px] font-bold text-critical-text"
                        aria-hidden
                        data-testid="nav-overdue"
                        data-nav-id={item.id}
                      >
                        {tasksOverdue} просроч.
                      </span>
                    ) : null}
                    {isBetaSection(item.id) ? (
                      <span
                        className={cn(
                          "shrink-0 rounded-full border border-border bg-card px-1.5 py-px text-[11px] font-medium text-muted-foreground",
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

/** Подпункты «Диалогов»: фильтры need-human / unanswered (через ?filter=); «Мои» нет — поля назначения в данных нет. */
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
    { id: "need-human", label: ru.sidebar.subNeedHuman, count: formatNavCount(indicators.dialogs.needHuman), countClass: "text-critical-text" },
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
                "transition-ui flex h-7 items-center justify-between gap-2 rounded-sm px-3 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground",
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
