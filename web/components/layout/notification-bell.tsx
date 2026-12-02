"use client";

import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { formatLocalHM } from "@/lib/clock";
import { Button } from "@/components/ui/button";
import { useEventsCenter, useMarkAllEventsRead } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

/**
 * Центр уведомлений — колокольчик с выпадающей панелью (этап 23): записи шины событий,
 * видимые роли сессии (GET /api/events), непрочитанные сверху, бейдж с числом непрочитанных,
 * «Отметить все прочитанными» (PUT mark-all-read, любая роль). Панель закрывается по клику
 * вне её и по Escape. Состояния loading/empty — честные.
 */
export function NotificationBell({ label }: { label: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const events = useEventsCenter();
  const markAll = useMarkAllEventsRead();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const unread = events.data?.unread ?? 0;
  const items = events.data?.notifications ?? [];

  return (
    <div ref={rootRef} className="relative">
      <Button
        variant="ghost"
        size="icon"
        className="relative"
        aria-label={`${label}: ${events.isPending ? "загрузка" : `${unread} непрочитанных`}`}
        aria-expanded={open}
        data-testid="bell-button"
        onClick={() => setOpen((v) => !v)}
      >
        <Bell aria-hidden />
        {unread > 0 ? (
          <span
            data-testid="bell-badge"
            className="font-data absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-chip bg-primary px-1 text-xs font-semibold leading-4 text-primary-foreground"
            aria-hidden
          >
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </Button>

      {open ? (
        <div
          data-testid="bell-panel"
          className="absolute right-0 top-[calc(100%+8px)] z-50 w-[min(360px,calc(100vw-32px))] rounded-sm border border-border bg-card shadow-lg"
          role="dialog"
          aria-label="Центр уведомлений"
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-sm font-medium">Уведомления</span>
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
          <div className="max-h-[320px] overflow-y-auto">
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
                      {!n.read ? <span className="mt-1 size-2 shrink-0 rounded-sm bg-primary" aria-label="непрочитано" /> : null}
                    </div>
                    <span className="font-data mt-0.5 block text-xs text-muted-foreground">{formatLocalHM(n.time)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
