"use client";

import dynamic from "next/dynamic";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { useActivity } from "@/lib/api/hooks";

/** Recharts тяжёлый (~120 КБ): грузится отдельным чанком после первой отрисовки страницы. */
const ActivityChart = dynamic(() => import("@/components/charts/activity-chart").then((m) => m.ActivityChart), {
  ssr: false,
  loading: () => <Skeleton className="h-60" />
});

export function ActivityCard() {
  const q = useActivity();
  const hasData = !!q.data && q.data.some((d) => d.ai > 0 || d.human > 0);
  // доля обращений, обработанных ИИ за неделю: сумма ai / (сумма ai + сумма human), в процентах
  const totals = q.data?.reduce((acc, d) => ({ ai: acc.ai + d.ai, human: acc.human + d.human }), { ai: 0, human: 0 });
  const aiPercent = totals && totals.ai + totals.human > 0 ? Math.round((totals.ai / (totals.ai + totals.human)) * 100) : null;
  return (
    <Card data-testid="activity">
      <CardHeader>
        <CardTitle>Активность за неделю</CardTitle>
      </CardHeader>
      <CardContent>
        {q.isPending ? (
          <Skeleton className="h-60" />
        ) : q.isError ? (
          <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />
        ) : !hasData ? (
          <EmptyState title="Пока нет активности" hint="График появится, когда AI-сотрудники начнут отвечать клиентам." />
        ) : (
          <>
            {aiPercent !== null && <p className="text-sm text-muted-foreground">ИИ обработал {aiPercent}% обращений за неделю</p>}
            <ActivityChart data={q.data} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
