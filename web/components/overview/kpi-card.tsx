/**
 * KPI без карточки: метка, крупное число и подсказка лежат прямо на фоне страницы.
 * Отсутствие данных (null) отличается от нулевого результата: 0 — полноценное значение.
 */
export function KpiCard({ label, value, hint, emptyHint }: {
  label: string;
  value: number | null;
  hint: string;
  emptyHint: string;
}) {
  const empty = value === null;
  return (
    <div className="flex h-full min-w-0 flex-col" data-kpi={label}>
      <span className="section-label">{label}</span>
      <div className="font-heading mt-2 text-[30px] font-medium leading-none lg:text-[40px]" aria-label={empty ? "нет данных" : undefined}>
        {empty ? "—" : value}
      </div>
      <div className="mt-1.5 text-[length:var(--text-xs)] text-muted-foreground">{empty ? emptyHint : hint}</div>
    </div>
  );
}
