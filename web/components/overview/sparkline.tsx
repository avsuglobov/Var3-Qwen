/**
 * Спарклайн KPI-карточки (R6, блок C): 7 точек честного ряда активности, hand-rolled SVG
 * (recharts для линии из 7 точек избыточен). Цвет — currentColor от родителя (токен через
 * текстовый класс, без хардкода). Доступно: role=img и подпись со значениями по дням —
 * скринридер слышит ряд, а не угадывает по линии.
 */
export function Sparkline({ points, testId = "kpi-sparkline" }: { points: number[]; testId?: string }) {
  const W = 100;
  const H = 32;
  const pad = 3;
  const max = Math.max(1, ...points);
  const step = points.length > 1 ? (W - pad * 2) / (points.length - 1) : 0;
  const xy = points.map((v, i) => {
    const x = pad + i * step;
    const y = H - pad - (v / max) * (H - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const last = xy[xy.length - 1]?.split(",");
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-8 w-full text-primary"
      role="img"
      aria-label={`За последние 7 дней, по дням: ${points.join(", ")}`}
      data-testid={testId}
      preserveAspectRatio="none"
    >
      <polyline points={xy.join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {last ? <circle cx={last[0]} cy={last[1]} r="2.5" fill="currentColor" /> : null}
    </svg>
  );
}
