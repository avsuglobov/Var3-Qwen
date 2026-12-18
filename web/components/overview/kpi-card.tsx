/**
 * KPI без карточки (этап 6 «Тёплой редакции»; правка приёмки 2.2): метка, крупное число и
 * подсказка лежат прямо на фоне страницы — без рамки, без заливки, без декоративных иконок.
 * Спарклайнов нет совсем и слота под них нет тоже (в макете «Тёплой редакции» линий нет —
 * этап 10 вернул их ошибочно, убраны вместе с зарезервированным местом): все четыре блока
 * одной высоты сами по себе, у каждого одинаковая структура. Критичное (эскалация)
 * помечается в блоке «Требует внимания» над KPI, не мелкой подписью под показателем.
 * Нет данных — «—» и подсказка. Плашка «Демо» — в меню профиля, не на KPI.
 */
export function KpiCard({ label, value, hint, emptyHint }: {
  label: string;
  value: number | null;
  hint: string;
  emptyHint: string;
}) {
  const empty = value === null || value === 0;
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
