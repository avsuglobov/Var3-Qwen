"use client";

import dynamic from "next/dynamic";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { PercentWithSample, MIN_SAMPLE, pluralRu } from "@/components/analytics/percent-with-sample";
import { useActivity } from "@/lib/api/hooks";

/** Recharts тяжёлый (~120 КБ): грузится отдельным чанком после первой отрисовки страницы. */
const ActivityChart = dynamic(() => import("@/components/charts/activity-chart").then((m) => m.ActivityChart), {
  ssr: false,
  loading: () => <Skeleton className="h-60" />
});

/**
 * «Активность за неделю» (этап 10 «Догон до макетов», A4.6): при малой выборке
 * (< MIN_SAMPLE обращений) графика нет — одна честная строка текста; плашки «мало данных»
 * рядом с графиком больше нет — либо данных достаточно и рисуем график с процентом, либо
 * выборка мала и график не показываем вовсе (линия из пары столбиков — шум, а не данные).
 * Честные состояния loading/error/empty сохранены.
 */
export function ActivityCard() {
  const q = useActivity();
  const hasData = !!q.data && q.data.some((d) => d.ai > 0 || d.human > 0);
  // доля обращений, обработанных ИИ за неделю: сумма ai / (сумма ai + сумма human), в процентах;
  // рядом — размер выборки (честный процент с выборкой, компонент percent-with-sample)
  const totals = q.data?.reduce((acc, d) => ({ ai: acc.ai + d.ai, human: acc.human + d.human }), { ai: 0, human: 0 });
  const aiPercent = totals && totals.ai + totals.human > 0 ? Math.round((totals.ai / (totals.ai + totals.human)) * 100) : null;
  const aiSample = totals ? totals.ai + totals.human : 0;
  const lowSample = hasData && aiSample < MIN_SAMPLE;
  return (
    <Card className="border-0" data-testid="activity">
      <CardHeader>
        <CardTitle className="text-xl">Активность за неделю</CardTitle>
      </CardHeader>
      <CardContent>
        {q.isPending ? (
          <Skeleton className="h-60" />
        ) : q.isError ? (
          <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />
        ) : !hasData ? (
          <EmptyState title="Пока нет активности" hint="График появится, когда AI-сотрудники начнут отвечать клиентам." />
        ) : lowSample ? (
          /* A4.6: выборка меньше MIN_SAMPLE — одна строка текста, без графика и без плашки «мало данных». */
          <p className="text-sm text-muted-foreground" data-testid="activity-low-sample">
            За неделю пока мало данных: {pluralRu(aiSample, ["обращение", "обращения", "обращений"])}. График появится, когда обращений станет больше.
          </p>
        ) : (
          <>
            {aiPercent !== null && (
              /* Честный процент: рядом — размер выборки (при выборке ≥ MIN_SAMPLE плашки «мало данных» не будет). */
              <p className="text-sm text-muted-foreground">
                ИИ обработал за неделю <PercentWithSample percent={aiPercent} sample={aiSample} unit={["обращение", "обращения", "обращений"]} testId="activity-ai-percent" />
              </p>
            )}
            <ActivityChart data={q.data} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
