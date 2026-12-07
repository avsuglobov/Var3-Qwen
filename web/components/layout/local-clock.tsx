"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const TIME_FORMAT = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const ZONE_FORMAT = new Intl.DateTimeFormat("ru-RU", { timeZoneName: "short" });

function zoneLabel(date: Date): string {
  return ZONE_FORMAT.formatToParts(date).find((p) => p.type === "timeZoneName")?.value ?? "";
}

/**
 * Часы по системному времени и часовому поясу ПК. До монтирования заглушка (нет расхождения гидрации).
 * Этап 10 «Догон до макетов» (A3): часы переехали из шапки в личное меню аватара (sidebar-bottom)
 * — role="group" валиден для axe внутри menu (menuitem-роли требуются только у пунктов действий).
 */
export function LocalClock({ className }: { className?: string }) {
  const [now, setNow] = useState<{ time: string; zone: string; iana: string } | null>(null);
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      setNow({ time: TIME_FORMAT.format(d), zone: zoneLabel(d), iana: Intl.DateTimeFormat().resolvedOptions().timeZone });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div
      className={cn(
        "font-data items-center gap-2 border-b border-transparent text-xs text-muted-foreground dark:border-primary dark:text-foreground",
        className
      )}
      role="group"
      aria-label="Местное время"
      title={now?.iana}
    >
      <span className="section-label">{now?.zone ?? "—"}</span>
      <time suppressHydrationWarning>{now?.time ?? "--:--:--"}</time>
    </div>
  );
}
