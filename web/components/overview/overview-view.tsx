"use client";

import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { ActivityCard } from "@/components/overview/activity-card";
import { JournalCard } from "@/components/overview/journal-card";
import { KpiSection } from "@/components/overview/kpi-section";
import { OnboardingCard } from "@/components/overview/onboarding-card";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { useCompanyProfile } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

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

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ActivityCard />
        <OnboardingCard />
      </div>

      <JournalCard />
    </div>
  );
}
