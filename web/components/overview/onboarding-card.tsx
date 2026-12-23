"use client";

import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useOnboarding } from "@/lib/api/hooks";
import { onboardingProgress } from "@/lib/selectors/overview";
import { ONBOARDING_STEP_ROUTES } from "@/lib/selectors/nav-indicators";
import { Button } from "@/components/ui/button";

/**
 * Онбординг — баннер одного следующего шага (этап 10 «Догон до макетов», A4.4): вместо
 * списка из 7 шагов-чекбоксов — одна строка «Следующий шаг настройки: <шаг>» с счётчиком
 * «Выполнено N из M шагов» и кнопкой «Начать →» на маршрут раздела, где шаг делается
 * (маршрут из ONBOARDING_STEP_ROUTES; у шага без маршрута кнопки нет — ссылку не выдумываем).
 * Все шаги выполнены или шагов нет — баннер скрыт вовсе (нечего показывать — не показываем).
 * Отметка шага выполняется сервером (api.onboarding.update), ручных чекбоксов больше нет.
 */
export function OnboardingCard() {
  const q = useOnboarding();
  const progress = q.data ? onboardingProgress(q.data) : null;
  const next = q.data?.find((s) => !s.done) ?? null;
  const route = next ? ONBOARDING_STEP_ROUTES[next.id] ?? null : null;

  if (q.isPending) {
    return (
      <Card data-testid="onboarding">
        <CardContent>
          <div className="space-y-3" aria-busy="true" aria-label="Загрузка шагов">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        </CardContent>
      </Card>
    );
  }
  if (q.isError) {
    return (
      <Card data-testid="onboarding">
        <CardContent>
          <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />
        </CardContent>
      </Card>
    );
  }
  // Всё пройдено (или шагов нет) — баннер скрыт (A4.4: «完成后隐藏»).
  if (!next || !progress) return null;

  return (
    // Баннер «Следующий шаг» — мягкая заливка без рамки (правка приёмки п.5, макет)
    <div className="rounded-card bg-muted px-5 py-4" data-testid="onboarding">
      <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3 sm:flex-nowrap">
        <div className="min-w-0 flex-1">
          {/* На узких экранах переносим заголовок, чтобы название следующего шага
              оставалось полностью читаемым; широкая компоновка остаётся компактной. */}
          <p className="whitespace-normal break-words font-heading text-lg font-medium sm:text-xl" data-testid="onboarding-next">
            Следующий шаг настройки: {next.name}
          </p>
          <p className="mt-0.5 text-[13px] text-muted-foreground" data-testid="onboarding-progress">
            Выполнено {progress.done} из {progress.total} шагов
          </p>
        </div>
        {route ? (
          <Button asChild className="shrink-0" data-testid="onboarding-start">
            <Link href={route}>
              Начать →
            </Link>
          </Button>
        ) : (
          <span className="shrink-0 text-[13px] text-muted-foreground" data-testid="onboarding-start">
            Маршрут шага не назначен
          </span>
        )}
      </div>
    </div>
  );
}
