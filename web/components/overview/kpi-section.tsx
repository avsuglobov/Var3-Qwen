"use client";

import { KpiCard } from "@/components/overview/kpi-card";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useActivity, useConversations, useDocuments, useLeads } from "@/lib/api/hooks";
import { computeKpis } from "@/lib/selectors/overview";

/**
 * Четыре показателя-сводки. Сетка 2×2 на мобильном, четыре в ряд от xl.
 * Состояния: загрузка, ошибка, отсутствие данных и успешный результат.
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
      <div className="grid min-w-0 grid-cols-2 gap-4 xl:grid-cols-4" aria-busy="true" aria-label="Загрузка сводки">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[92px]" />)}
      </div>
    );
  }
  const k = computeKpis(leads.data, documents.data, conversations.data);
  return (
    <div className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-6 xl:grid-cols-4">
      <KpiCard label="Лиды в базе" value={k.leads} hint={`Всего лидов в базе: ${k.leads}`} emptyHint="Лиды появятся после подключения каналов" />
      <KpiCard label="Созданные счета" value={k.documents} hint="ИИ готовит по шаблону" emptyHint="Счета появятся, когда ИИ подготовит первый документ" />
      <KpiCard label="Сообщения от ИИ" value={k.aiMessages} hint="Ответы из базы знаний" emptyHint="Подключите канал и включите AI-сотрудника" />
      <KpiCard label="Передано менеджеру" value={k.handedOff} hint="Передача по правилам" emptyHint="Передачи появятся по правилам согласования" />
    </div>
  );
}
