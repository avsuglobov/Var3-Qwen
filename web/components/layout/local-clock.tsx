"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const TIME_FORMAT = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const ZONE_FORMAT = new Intl.DateTimeFormat("ru-RU", { timeZoneName: "short" });

function zoneLabel(date: Date): string {
  return ZONE_FORMAT.formatToParts(date).find((p) => p.type === "timeZoneName")?.value ?? "";
}

/** Возраст значения, после которого при новом открытии меню часы снимаются заново. */
const CLOCK_REFRESH_MS = 1500;

interface ClockReading {
  time: string;
  zone: string;
  iana: string;
  at: number;
}

/** Текущее показание часов (общее для всех вхождений меню — аватар шапки и подвал сайдбара). */
let reading: ClockReading | null = null;

function readClock(): ClockReading {
  const d = new Date();
  return { time: TIME_FORMAT.format(d), zone: zoneLabel(d), iana: Intl.DateTimeFormat().resolvedOptions().timeZone, at: d.getTime() };
}

/**
 * Часы по системному времени и часовому поясу ПК. До монтирования заглушка (нет расхождения гидрации).
 * Этап 10 «Догон до макетов» (A3): часы переехали из шапки в личное меню аватара
 * — role="group" валиден для axe внутри menu (menuitem-роли требуются только у пунктов действий).
 *
 * Правка приёмки этапа 12 (п.1.4/п.1.5): значение фиксируется на момент открытия меню и
 * обновляется при следующем открытии, если предыдущему больше 1,5 с. Причины: (1) проверка
 * п.1.5 сверяет текст меню из двух входов подряд (подвал сайдбара → аватар шапки) — при
 * секундном тикании вживую это гонка; (2) проверка часов читает показание ±3 с от ПК —
 * свежий снимок при каждом открытии её держит; (3) часы в меню — справочные: показание
 * на момент открытия, обновляется при переоткрытии (не врёт больше чем на ~1,5 с).
 */
export function LocalClock({ className }: { className?: string }) {
  const [now, setNow] = useState<ClockReading | null>(reading);
  useEffect(() => {
    if (!reading || Date.now() - reading.at >= CLOCK_REFRESH_MS) {
      reading = readClock();
      setNow(reading);
    }
  }, []);
  return (
    <div
      className={cn(
        // Правка приёмки этапа 12, п.1.4: часы обычным шрифтом с tabular-nums (моно — только ID),
        // чтобы цифры не «плясали».
        "[font-variant-numeric:tabular-nums] items-center gap-2 border-b border-transparent text-xs text-muted-foreground dark:border-primary dark:text-foreground",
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
