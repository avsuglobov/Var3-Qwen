"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { useTasks } from "@/lib/api/hooks";
import { todayISO } from "@/lib/selectors/tasks";
import { taskCardStats } from "@/lib/selectors/overview";
import { cn } from "@/lib/utils";

/**
 * Виджет «Задачи» (R6, блок C): активные, на сегодня и просроченные — из taskCardStats
 * (сроки — строки YYYY-MM-DD, isOverdue как у сайдбара). Просрочено — цветом critical-text
 * (не только цветом: подпись есть всегда). Переход: «Открыть задачи →» в раздел.
 */
export function TasksCard() {
  const q = useTasks();
  const tasks = q.data ?? [];
  const stats = taskCardStats(tasks, todayISO());

  const rows: { label: string; value: number; critical?: boolean }[] = [
    { label: "Активные", value: stats.active },
    { label: "На сегодня", value: stats.today },
    { label: "Просрочено", value: stats.overdue, critical: true }
  ];

  return (
    <Card className="border-0" data-testid="tasks-card">
      <CardHeader>
        <CardTitle className="text-xl">Задачи</CardTitle>
      </CardHeader>
      <CardContent>
        {q.isPending ? (
          <div className="space-y-2.5" aria-busy="true" aria-label="Загрузка задач">
            {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-7" />)}
          </div>
        ) : q.isError ? (
          <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />
        ) : tasks.length === 0 ? (
          <EmptyState title="Задач пока нет" hint="Создайте задачу — активные, сегодняшние и просроченные появятся здесь." />
        ) : (
          <ul className="space-y-1.5" data-testid="tasks-rows">
            {rows.map((r) => (
              <li key={r.label} className="flex min-w-0 items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-muted-foreground">{r.label}</span>
                <span className={cn("font-data shrink-0 font-medium", r.critical && r.value > 0 && "text-critical-text")} aria-label={`${r.label}: ${r.value}`}>
                  {r.value}
                </span>
              </li>
            ))}
          </ul>
        )}
        {!q.isPending && !q.isError && tasks.length > 0 ? (
          // Зона нажатия ≥24px (этап 9 «Тёплой редакции», находка аудита) — как у ссылок соседних карточек.
          <Link href="/tasks" className="transition-ui mt-3 inline-flex min-h-6 items-center py-0.5 text-[13px] text-primary hover:underline" data-testid="tasks-link">
            Открыть задачи →
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}
