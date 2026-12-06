"use client";

import { FileText, MessageSquare, UserCheck, Users } from "lucide-react";
import { KpiCard } from "@/components/overview/kpi-card";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useActivity, useConversations, useDocuments, useLeads } from "@/lib/api/hooks";
import { activitySeries, computeKpis, seriesIsDrawable } from "@/lib/selectors/overview";

/**
 * Четыре показателя-сводки без карточек (этап 6 «Тёплой редакции»: числа прямо на фоне,
 * со спарклайнами из честных рядов). Ряд за 7 дней есть
 * только у активности (сервер считает из message.date) — он идёт на «Сообщения от ИИ» и
 * «Передано менеджеру»; у «Лидов» и «Счетов» честного ряда нет (в сиде «настенные» времена) —
 * показатели без спарклайна. Состояния: загрузка (скелетон), ошибка (с «Повторить»), нет данных
 * («—» и подсказка), успех.
 */
export function KpiSection() {
  const leads = useLeads();
  const documents = useDocuments();
  const conversations = useConversations();
  const activity = useActivity();
  const queries = [leads, documents, conversations, activity];
  const failed = queries.find((q) => q.isError);

  if (failed?.error) {
    return (
      <Card>
        <ErrorState message={failed.error.message} onRetry={() => queries.forEach((q) => { if (q.isError) void q.refetch(); })} />
      </Card>
    );
  }
  if (!leads.data || !documents.data || !conversations.data || !activity.data) {
    return (
      <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true" aria-label="Загрузка сводки">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[124px]" />)}
      </div>
    );
  }
  const k = computeKpis(leads.data, documents.data, conversations.data);
  const aiSeries = activitySeries(activity.data, "ai");
  const humanSeries = activitySeries(activity.data, "human");
  return (
    <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard label="Лиды за период" value={k.leads} icon={Users} hint={`В базе сейчас: ${k.leads}`} emptyHint="Лиды появятся после подключения каналов" />
      <KpiCard label="Созданные счета" value={k.documents} icon={FileText} hint="ИИ готовит по шаблону" emptyHint="Счета появятся, когда ИИ подготовит первый документ" />
      <KpiCard
        label="Сообщения от ИИ"
        value={k.aiMessages}
        icon={MessageSquare}
        hint="Ответы из базы знаний"
        emptyHint="Подключите канал и включите AI-сотрудника"
        series={seriesIsDrawable(aiSeries) ? aiSeries : null}
        testId="kpi-sparkline-ai"
      />
      <KpiCard
        label="Передано менеджеру"
        value={k.handedOff}
        icon={UserCheck}
        critical={k.escalated > 0}
        hint={k.escalated > 0 ? "Есть эскалация (КРИТИЧНО)" : "Передача по правилам"}
        emptyHint="Передачи появятся по правилам согласования"
        series={seriesIsDrawable(humanSeries) ? humanSeries : null}
        testId="kpi-sparkline-human"
      />
    </div>
  );
}
