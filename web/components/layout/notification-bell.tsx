"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { formatLocalHM } from "@/lib/clock";
import { Button } from "@/components/ui/button";
import { useEventsCenter, useMarkAllEventsRead } from "@/lib/api/hooks";
import { useUi } from "@/lib/stores/ui-store";
import { cn } from "@/lib/utils";

/**
 * Центр уведомлений — колокольчик с выпадающей панелью (этап 23): записи шины событий,
 * видимые роли сессии (GET /api/events), непрочитанные сверху, «Отметить все прочитанными»
 * (PUT mark-all-read, любая роль). Правка приёмки этапа 12 (п.2 и п.1.3):
 *  — открытие управляется общим состоянием оверлеев шапки (одновременно открыт только один);
 *  — время записи обычным шрифтом приглушённым цветом (моно — только ID);
 *  — заголовок «Уведомления» — тот же serif-заголовок секций, что у виджетов (h2 20px);
 *  — список с внутренней прокруткой, снизу постоянная ссылка «Все уведомления»
 *    (на вкладку «Автоматизации» «Настроек» — тумблеры доставки событий);
 *  — индикатор непрочитанного — нейтральный бейдж с ЧИСЛОМ непрочитанных (п.2.1 этапа 13);
 *    если среди непрочитанных есть срочные (эскалация/ошибка агента) — бейдж цветом «опасность»,
 *    без срочных — нейтральный.
 */
export function NotificationBell({ label }: { label: string }) {
  const overlay = useUi((s) => s.headerOverlay);
  const setHeaderOverlay = useUi((s) => s.setHeaderOverlay);
  const events = useEventsCenter();
  const markAll = useMarkAllEventsRead();
  const open = overlay === "bell";
  const rootRef = useRef<HTMLDivElement>(null);
  // П1 (доступность): Escape закрывает панель и возвращает фокус на кнопку-триггер
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Панель колокольчика — не Radix: закрывается сама по Escape и клику вне (п.1.3 этапа 12);
  // открытие другого оверлея шапки закрывает её через общий headerOverlay.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setHeaderOverlay(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setHeaderOverlay(null);
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, setHeaderOverlay]);

  const unread = events.data?.unread ?? 0;
  const items = events.data?.notifications ?? [];

  // Срочные записи (эскалации/ошибки) — цвет «опасность»: в шине событий это коды
  // handoff.requested (передача менеджеру) и agent.error (критичная ошибка сотрудника);
  // в демо-данных эскалация помечена типом «alert».
  const isUrgent = (type: string | null) => type === "handoff.requested" || type === "agent.error" || type === "alert";
  // П.2.1 этапа 13: среди непрочитанных есть срочные — бейдж числа цветом «опасность»
  const hasUrgentUnread = items.some((n) => !n.read && isUrgent(n.type));

  return (
    <div className="relative h-[var(--control-touch-target)] w-[var(--control-touch-target)] lg:h-[var(--control-height)] lg:w-[var(--control-height)]" ref={rootRef}>
      <Button
        ref={triggerRef}
        variant="ghost"
        size="icon"
        className="relative min-h-11 min-w-11 lg:min-h-9 lg:min-w-9"
        aria-label={`${label}: ${events.isPending ? "загрузка" : `${unread} непрочитанных`}`}
        aria-expanded={open}
        data-testid="bell-button"
        onClick={() => setHeaderOverlay(open ? null : "bell")}
      >
        <Bell className="size-[var(--control-icon-size)]" aria-hidden />
        {/* П.2.1 этапа 13: число непрочитанных — нейтральный бейдж; есть срочные
            (эскалация/ошибка) — бейдж цветом «опасность». До 9 — число, дальше «9+». */}
        {unread > 0 ? (
          <span
            data-testid="bell-badge"
            data-urgent={hasUrgentUnread ? "true" : undefined}
            className={cn(
              "absolute right-0.5 top-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-medium leading-none",
              hasUrgentUnread ? "bg-critical text-on-critical" : "bg-muted-foreground text-background"
            )}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </Button>

      {open ? (
        <div
          data-testid="bell-panel"
          // П.7 этапа 13: на <sm панель прижата к краям экрана (fixed) — триггер на узких
          // экранах не у правого края вьюпорта, и absolute-панель выходила за левый край
          className="absolute right-0 top-[calc(100%+8px)] z-[var(--z-popover)] w-[min(360px,calc(100vw-32px))] rounded-sm border border-border bg-card shadow-pop max-sm:fixed max-sm:inset-x-2 max-sm:top-[calc(var(--topbar-h)+8px)] max-sm:w-auto"
          role="dialog"
          aria-labelledby="bell-panel-title"
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            {/* Заголовок секции — serif 20px, как у виджетов Обзора (h2 serif глобально) */}
            <h2 id="bell-panel-title" className="text-xl">Уведомления</h2>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              data-testid="bell-mark-all"
              disabled={markAll.isPending || unread === 0}
              onClick={() => markAll.mutate()}
            >
              Отметить всё прочитанным
            </Button>
          </div>
          <div className="max-h-[320px] overflow-y-auto" role="region" aria-label="Список уведомлений" tabIndex={0}>
            {events.isPending ? (
              <p className="px-3 py-4 text-sm text-muted-foreground" data-testid="bell-loading">
                Загрузка…
              </p>
            ) : items.length === 0 ? (
              <p className="px-3 py-4 text-sm text-muted-foreground" data-testid="bell-empty">
                Событий пока нет — новые появятся здесь
              </p>
            ) : (
              <ul data-testid="bell-list">
                {items.map((n) => (
                  <li
                    key={n.id}
                    data-testid="bell-item"
                    className={cn("border-b border-border/60 px-3 py-2 text-sm last:border-b-0", !n.read && "bg-accent-soft/60")}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className={cn("min-w-0 flex-1", !n.read && "font-medium")}>{n.text}</span>
                      {/* Непрочитано — нейтральная точка; срочное (эскалация/ошибка) — опасность */}
                      {!n.read ? (
                        <>
                          <span
                            className={cn("mt-1 size-2 shrink-0 rounded-full", isUrgent(n.type) ? "bg-critical" : "bg-muted-foreground")}
                            aria-hidden="true"
                          />
                          <span className="sr-only">{isUrgent(n.type) ? "Срочное, непрочитано" : "Непрочитано"}</span>
                        </>
                      ) : null}
                    </div>
                    {/* Время — обычным шрифтом приглушённым цветом (моно — только ID, п.2) */}
                    <span className="mt-0.5 block text-xs text-muted-foreground">{formatLocalHM(n.time)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {/* Нижняя строка не обрезается: постоянная ссылка «Все уведомления» (тумблеры доставки
              событий — вкладка «Автоматизации» «Настроек») */}
          <div className="border-t border-border px-3 py-2" data-testid="bell-footer">
            <Link href="/settings?tab=automation" className="inline-flex min-h-11 items-center text-sm text-primary hover:underline">
              Все уведомления
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
