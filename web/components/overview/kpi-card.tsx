import { AlertTriangle } from "lucide-react";
import { Sparkline } from "@/components/overview/sparkline";
import { seriesIsDrawable } from "@/lib/selectors/overview";

/**
 * KPI без карточки (этап 6 «Тёплой редакции») — чистка этапа 10 «Догон до макетов» (A4.3):
 * декоративных иконок нет (структуру держат метка, число и подсказка, как в макете);
 * критичное (эскалация) помечено иконкой и текстом, а не только цветом — эта иконка
 * смысловая, её оставили. Спарклайн рисуется только из честного ряда длиной
 * ≥ SERIES_MIN_POINTS (7 точек) — короткая линия из пары точек удалена как шум.
 * Ряд есть только у показателей с реальной помеченной датой (активность из message.date);
 * где ряда нет, показатель без линии, а не с выдуманной.
 * Одна высота: под спарклайн зарезервирован слот фиксированной высоты — у всех четырёх
 * показателей подписи выровнены по одной линии, даже где линии нет.
 * Плашка «Демо» — одна на странице, в PageHeader.
 */
export function KpiCard({ label, value, hint, emptyHint, critical = false, series = null, testId }: {
  label: string;
  value: number | null;
  hint: string;
  emptyHint: string;
  critical?: boolean;
  /** Честный ряд по дням (≥ SERIES_MIN_POINTS точек) или null — спарклайна нет. */
  series?: number[] | null;
  testId?: string;
}) {
  const empty = value === null || value === 0;
  const drawable = series !== null && !empty && seriesIsDrawable(series);
  return (
    <div className="flex min-w-0 flex-col" data-kpi={label}>
      <span className="section-label">{label}</span>
      <div className="font-data mt-2 text-[30px] font-medium leading-none" aria-label={empty ? "нет данных" : undefined}>
        {empty ? "—" : value}
      </div>
      {/* Зарезервированный слот под спарклайн: одна высота у всех показателей (A4.3). */}
      <div className="mt-3 flex h-8 items-end" data-testid={testId ? `${testId}-slot` : undefined}>
        {drawable ? (
          <div className={critical ? "w-full text-critical" : "w-full text-primary"}>
            <Sparkline points={series} testId={testId} />
          </div>
        ) : null}
      </div>
      <div className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
        {critical ? <AlertTriangle className="size-3.5 shrink-0 text-critical" aria-hidden /> : null}
        <span>{empty ? emptyHint : hint}</span>
      </div>
    </div>
  );
}
