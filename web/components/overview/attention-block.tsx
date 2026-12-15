"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useLeads } from "@/lib/api/hooks";
import { computeKpis } from "@/lib/selectors/overview";
import { useNavIndicators } from "@/lib/hooks/use-nav-indicators";

/** «диалог / диалога / диалогов», «задача / задачи / задач» для строк блока. */
function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/**
 * Блок «Требует внимания» (правка приёмки 2.1, макет «Обзора»): мягкая заливка без рамки
 * над KPI. Строка = текст + кнопка действия; акцентная кнопка одна — у критичной строки
 * («красный баннер» макета остаётся здесь). Порядок: критичные эскалации → диалоги, ждущие
 * человека → просроченные задачи. Честность: счётчик не посчитан (данные не загружены) или
 * равен нулю — строки нет; нет ни одной строки — блока нет вовсе. Критичная эскалация
 * живёт здесь, а не мелкой подписью под KPI.
 */
export function AttentionBlock() {
  const leads = useLeads();
  const indicators = useNavIndicators();

  const escalated = leads.data ? computeKpis(leads.data, [], []).escalated : null;
  const firstEscalated = leads.data?.find((l) => /эскалац/i.test(l.note ?? ""));
  const needHuman = indicators.dialogs.needHuman;
  const overdue = indicators.tasks.overdue;

  const rows: { critical?: boolean; text: ReactNode; action: string; href: string }[] = [];
  if (escalated && escalated > 0) {
    rows.push({
      critical: true,
      // заголовок строки («Критичная эскалация.») добавляется при рендере — здесь только суть
      text:
        escalated === 1 && firstEscalated
          ? `${firstEscalated.name} ждёт менеджера`
          : `${escalated} ${plural(escalated, "лид", "лида", "лидов")} ждут менеджера`,
      action: "Открыть диалог",
      href: "/dialogs"
    });
  }
  if (needHuman && needHuman > 0) {
    rows.push({
      text: `${needHuman} ${plural(needHuman, "диалог требует человека", "диалога требуют человека", "диалогов требуют человека")}`,
      action: "К диалогам",
      href: "/dialogs?filter=need-human"
    });
  }
  if (overdue && overdue > 0) {
    rows.push({
      text: `Просрочено задач: ${overdue}`,
      action: "Открыть задачи",
      href: "/tasks"
    });
  }

  if (rows.length === 0) return null;

  return (
    <div className="rounded-card bg-accent-soft px-5 py-2.5" data-testid="attention-block">
      {rows.map((row) => (
        <div key={row.href} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2" data-testid="attention-row" data-critical={row.critical ? "true" : undefined}>
          {row.critical ? (
            // цветом «опасность» — только заголовок строки; остальной текст обычным цветом
            <p className="min-w-0 text-sm text-foreground">
              <span className="font-semibold text-critical-text">Критичная эскалация. </span>
              {row.text}
            </p>
          ) : (
            <p className="min-w-0 text-sm text-foreground">{row.text}</p>
          )}
          <Button asChild variant={row.critical ? "default" : "secondary"} size="sm" className="shrink-0">
            <Link href={row.href} data-testid="attention-action">{row.action}</Link>
          </Button>
        </div>
      ))}
    </div>
  );
}
