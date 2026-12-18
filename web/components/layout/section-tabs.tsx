import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Вкладки раздела («Тёплая редакция»): бывшие пункты меню стали вкладками страниц —
 * «CRM»: Сделки / Лиды / Документы; «AI-сотрудники»: Сотрудники / Цепочки;
 * «Задачи»: Задачи / Календарь. Выбор вкладки — адрес (?tab=<id>): старые URL
 * (lib/nav-redirects) и глубокие ссылки открывают нужную вкладку; активная вкладка
 * подсвечивается линией accent-а. Серверный компонент: вкладка приходит из searchParams
 * страницы, переключение — переход по ссылке (без клиентского состояния).
 */
export interface SectionTab {
  /** Значение ?tab= для ссылки. */
  id: string;
  label: string;
}

export function SectionTabs({ tabs, active, basePath, label }: {
  tabs: readonly SectionTab[];
  /** Активная вкладка (валидация — на странице); совпадения по id. */
  active: string;
  /** Базовый путь раздела, например «/crm». */
  basePath: string;
  /** Доступное имя группы вкладок (aria-label). */
  label: string;
}) {
  return (
    <nav aria-label={label} className="min-w-0 border-b border-border" data-testid="section-tabs">
      <ul className="flex items-center gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const isActive = tab.id === active;
          return (
            <li key={tab.id}>
              <Link
                href={`${basePath}?tab=${tab.id}`}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "transition-ui inline-flex h-[var(--control-touch-target)] sm:h-9 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-[length:var(--text-sm)]",
                  isActive
                    ? "border-primary font-semibold text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
                data-testid="section-tab"
                data-tab-id={tab.id}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
