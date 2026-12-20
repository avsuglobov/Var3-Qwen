"use client";

import { KpiCard } from "@/components/overview/kpi-card";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useActivity, useConversations, useDocuments, useLeads } from "@/lib/api/hooks";
import { computeKpis } from "@/lib/selectors/overview";

/**
 * Четыре показателя-сводки без карточек (этап 6 «Тёплой редакции»: числа прямо на фоне;
 * правка приёмки 2.2: без спарклайнов — в макете их нет, слот под линию убран, все блоки
 * одной высоты за счёт одинаковой структуры). Сетка 2×2 на мобильном (правка 2.3: без
 * пустых дыр от спарклайн-слотов), четыре в ряд от xl. Состояния: загрузка (скелетон),
 * ошибка (с «Повторить»), нет данных («—» и подсказка), успех.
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
      <KpiCard label="Лиды за период" value={k.leads} hint={`В базе сейчас: ${k.leads}`} emptyHint="Лиды появятся после подключения каналов" />
      <KpiCard label="Созданные счета" value={k.documents} hint="ИИ готовит по шаблону" emptyHint="Счета появятся, когда ИИ подготовит первый документ" />
      <KpiCard label="Сообщения от ИИ" value={k.aiMessages} hint="Ответы из базы знаний" emptyHint="Подключите канал и включите AI-сотрудника" />
      <KpiCard label="Диалоги у менеджера" value={k.managerConversations} hint="Диалоги в режиме «Менеджер отвечает»" emptyHint="Здесь появятся диалоги, переданные менеджеру" />
    </div>
  );
}
