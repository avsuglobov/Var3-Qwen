"use client";

import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { ActivityCard } from "@/components/overview/activity-card";
import { FunnelCard } from "@/components/overview/funnel-card";
import { JournalCard } from "@/components/overview/journal-card";
import { KpiSection } from "@/components/overview/kpi-section";
import { OnboardingCard } from "@/components/overview/onboarding-card";
import { SourcesCard } from "@/components/overview/sources-card";
import { TasksCard } from "@/components/overview/tasks-card";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { useCompanyProfile } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

/**
 * «Обзор» (R6, блок C): KPI со спарклайнами из честных рядов, ниже — сетка в две колонки.
 * Слева: активность за неделю и лента событий; справа: онбординг, воронка, источники диалогов,
 * задачи — все виджеты с переходами в свои разделы и честными состояниями
 * loading/error/empty. На узких экранах колонки складываются в одну.
 */
export function OverviewView() {
  const qc = useQueryClient();
  const fetching = useIsFetching() > 0;
  // Плашка «Демо» (этап 31): только когда данные загружены кнопкой «Загрузить демо-данные».
  const demo = useCompanyProfile().data?.demoMode === true;
  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Обзор"
        description="Сводка по работе AI-сотрудников и текущая активность"
        demo={demo}
        actions={
          <Button variant="secondary" onClick={() => void qc.invalidateQueries()} aria-busy={fetching}>
            <RefreshCw className={cn(fetching && "animate-spin")} aria-hidden />
            Обновить
          </Button>
        }
      />

      <KpiSection />

      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <ActivityCard />
          <JournalCard />
        </div>
        <div className="min-w-0 space-y-4">
          <OnboardingCard />
          <FunnelCard />
          <SourcesCard />
          <TasksCard />
        </div>
      </div>
    </div>
  );
}
