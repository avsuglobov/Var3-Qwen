"use client";

import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { ActivityCard } from "@/components/overview/activity-card";
import { AttentionBlock } from "@/components/overview/attention-block";
import { FunnelCard } from "@/components/overview/funnel-card";
import { JournalCard } from "@/components/overview/journal-card";
import { KpiSection } from "@/components/overview/kpi-section";
import { OnboardingCard } from "@/components/overview/onboarding-card";
import { SourcesCard } from "@/components/overview/sources-card";
import { TasksCard } from "@/components/overview/tasks-card";
import { OnboardingWizardLauncher } from "@/components/onboarding/onboarding-wizard";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * «Обзор» (R6, блок C): над KPI — блок «Требует внимания» (правка приёмки 2.1: критичные
 * эскалации красной строкой, диалоги с человеком, просрочки; если проблем нет — блока нет),
 * ниже — KPI без спарклайнов и сетка в две колонки. Сразу под KPI — баннер «Следующий шаг
 * настройки» на всю ширину (правка приёмки: как в макете overview-*.png). Слева: активность
 * за неделю и лента событий; справа: воронка, источники диалогов, задачи — все виджеты
 * с переходами в свои разделы и честными состояниями loading/error/empty. На узких экранах
 * колонки складываются в одну.
 */
export function OverviewView() {
  const qc = useQueryClient();
  const fetching = useIsFetching() > 0;
  return (
    <div className="min-w-0 space-y-[var(--space-page-stack)]">
      <PageHeader
        title="Обзор"
        description="Что происходит с AI-сотрудниками сегодня"
        actions={
          <>
            {/* Волна 6 (Шаг 22): «Мастер настройки» рядом с «Обновить»; autoOpen — визард
                открывается сам, когда администратор вошёл в пустой воркспейс (раз на браузер). */}
            <OnboardingWizardLauncher autoOpen />
            <Button variant="secondary" onClick={() => void qc.invalidateQueries()} aria-busy={fetching}>
              <RefreshCw className={cn(fetching && "animate-spin")} aria-hidden />
              Обновить
            </Button>
          </>
        }
      />

      <AttentionBlock />
      <KpiSection />
      {/* Баннер «Следующий шаг настройки» — на всю ширину под KPI (правка приёмки, макет),
          не в правой колонке сетки. */}
      <OnboardingCard />

      <div className="grid min-w-0 items-start gap-3 sm:gap-4 xl:grid-cols-2">
        <div className="min-w-0 space-y-[var(--space-section-stack)]">
          <ActivityCard />
          <JournalCard />
        </div>
        <div className="min-w-0 space-y-[var(--space-section-stack)]">
          <FunnelCard />
          <SourcesCard />
          <TasksCard />
        </div>
      </div>
    </div>
  );
}
