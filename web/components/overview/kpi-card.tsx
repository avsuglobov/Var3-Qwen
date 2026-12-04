import { AlertTriangle, ArrowUpRight, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Sparkline } from "@/components/overview/sparkline";

/**
 * Карточка-сводка (R6, блок C: + спарклайн). Нет данных — «—» и подсказка; критичное (эскалация)
 * помечено иконкой и текстом, а не только цветом. Спарклайн рисуется только из честного ряда
 * (seriesIsDrawable: ≥2 точек) — ряд есть только у карточек с реальной помечной датой
 * (активность из message.date); где ряда нет, карточка без линии, а не с выдуманной. Плашка
 * «Демо» — одна на странице, в PageHeader.
 */
export function KpiCard({ label, value, hint, emptyHint, critical = false, icon: Icon, series = null, testId }: {
  label: string;
  value: number | null;
  hint: string;
  emptyHint: string;
  critical?: boolean;
  icon: LucideIcon;
  /** Честный ряд по дням (7 точек) или null — спарклайна нет. */
  series?: number[] | null;
  testId?: string;
}) {
  const empty = value === null || value === 0;
  const drawable = series !== null && series.length >= 2 && !empty;
  return (
    <Card className="p-5" data-kpi={label}>
      <div className="mb-3 flex items-center gap-2">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        <span className="section-label">{label}</span>
      </div>
      <div className="font-data text-[30px] font-medium leading-none" aria-label={empty ? "нет данных" : undefined}>
        {empty ? "—" : value}
      </div>
      {drawable ? (
        <div className={critical ? "mt-3 text-critical" : "mt-3 text-primary"}>
          <Sparkline points={series} testId={testId} />
        </div>
      ) : null}
      <div className="mt-3 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
        {critical ? <AlertTriangle className="size-3.5 shrink-0 text-critical" aria-hidden /> : <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />}
        <span>{empty ? emptyHint : hint}</span>
      </div>
    </Card>
  );
}
