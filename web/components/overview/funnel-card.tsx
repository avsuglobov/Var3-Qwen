"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { useFunnels, useLeads, useStages } from "@/lib/api/hooks";
import { funnelIsFlat, funnelRows } from "@/lib/selectors/overview";
import { cn } from "@/lib/utils";

/**
 * Виджет «Воронка» (R6, блок C): лиды первой воронки по стадиям — порядок и набор стадий из
 * funnel.stages, названия из справочника. Стадия без записи в справочнике не показывается
 * (битые данные — без выдуманных имён). Этап 10 «Догон до макетов» (A4.5): когда стадий
 * немного и значения почти равны (funnelIsFlat: ≤ 4 стадий, разброс ≤ 1) — полосы одинаковой
 * длины не несут информации, показываем плоский список «название — число» (как в макете);
 * при заметной разнице значений остаётся полоса — доля стадии от максимума (токен primary).
 * Переход: «Открыть CRM →» с ?funnel= — CRM откроет эту воронку по deep-link. Данные не
 * загружены — честные состояния loading/error/empty.
 */
export function FunnelCard() {
  const funnelsQ = useFunnels();
  const stagesQ = useStages();
  const leadsQ = useLeads();
  const loading = funnelsQ.isPending || stagesQ.isPending || leadsQ.isPending;
  const error = funnelsQ.isError ? funnelsQ.error : stagesQ.isError ? stagesQ.error : leadsQ.isError ? leadsQ.error : null;
  const retry = () => { void funnelsQ.refetch(); void stagesQ.refetch(); void leadsQ.refetch(); };

  const funnel = funnelsQ.data?.[0] ?? null;
  const rows = funnel && stagesQ.data && leadsQ.data ? funnelRows(leadsQ.data, funnel, stagesQ.data) : [];
  const max = Math.max(0, ...rows.map((r) => r.count));
  const flat = funnelIsFlat(rows);

  return (
    <Card className="border-0" data-testid="funnel-card">
      <CardHeader>
        <CardTitle className="text-xl">Воронка{funnel ? ` · ${funnel.name}` : ""}</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-2.5" aria-busy="true" aria-label="Загрузка воронки">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-6" />)}
          </div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={retry} />
        ) : !funnel || rows.length === 0 ? (
          <EmptyState title="Воронок пока нет" hint="Создайте лид в CRM — воронка появится здесь по стадиям." />
        ) : (
          <ul className="space-y-2.5" data-testid="funnel-rows" data-flat={flat ? "true" : undefined}>
            {rows.map((r) =>
              flat ? (
                // A4.5: почти равные малые значения — плоский список «название — число», без полос
                <li key={r.id} className="flex min-w-0 items-center justify-between gap-3 text-sm" data-testid="funnel-row">
                  <span className="min-w-0 truncate text-muted-foreground" title={r.name}>{r.name}</span>
                  <span className="font-data shrink-0 font-medium" aria-label={`${r.name}: ${r.count}`}>{r.count}</span>
                </li>
              ) : (
                <li key={r.id} className="flex min-w-0 items-center gap-3 text-sm" data-testid="funnel-row">
                  <span className="w-28 shrink-0 truncate text-muted-foreground" title={r.name}>{r.name}</span>
                  <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-chip bg-muted" aria-hidden data-testid="funnel-bar">
                    <span className={cn("block h-full bg-muted-foreground/60")} style={{ width: max > 0 ? `${Math.round((r.count / max) * 100)}%` : "0%" }} />
                  </span>
                  <span className="font-data w-8 shrink-0 text-right" aria-label={`${r.name}: ${r.count}`}>{r.count}</span>
                </li>
              )
            )}
          </ul>
        )}
        {funnel && !loading && !error ? (
          <Link href={`/crm?funnel=${funnel.id}`} className="transition-ui mt-3 inline-flex min-h-6 items-center py-0.5 text-[13px] text-primary hover:underline" data-testid="funnel-link">
            Открыть CRM →
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}
