"use client";

import { ScrollText } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { useAiTraces } from "@/lib/api/hooks";

const fmtTime = (ts: number): string => new Date(ts).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const fmtNum = (n: number): string => n.toLocaleString("ru-RU");

/**
 * Журнал трассировки вызовов ИИ (Промпт 2.1, только admin): последние 200 вызовов LLM-шлюза
 * воркспейса — провайдер и модель, был ли fallback, sourceIds базы знаний, токены, задержка
 * и статус. Метаданные без текстов сообщений (ПДн диалогов в трейсах не хранится).
 */
export function AiTracesCard() {
  const q = useAiTraces();

  if (q.isPending) {
    return (
      <Card data-testid="ai-traces-card">
        <CardContent className="space-y-2 pt-4">
          <Skeleton className="h-6 w-2/5" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      </Card>
    );
  }
  if (q.isError) {
    return (
      <Card data-testid="ai-traces-card">
        <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />
      </Card>
    );
  }

  const { traces, usageToday, limits } = q.data;

  return (
    <Card data-testid="ai-traces-card">
      <CardContent className="space-y-3 pt-4">
        <div className="flex items-center gap-2">
          <ScrollText className="size-4 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium" data-testid="ai-traces-title">Журнал вызовов ИИ (трассировка)</p>
        </div>
        <p className="text-[12.5px] text-muted-foreground" data-testid="ai-traces-usage">
          Сегодня: {fmtNum(usageToday.requests)} запросов / {fmtNum(usageToday.totalTokens)} токенов из лимита {fmtNum(limits.maxRequestsPerDay)} / {fmtNum(limits.maxTokensPerDay)}.
          Хранятся последние 200 вызовов; тексты сообщений не логируются.
        </p>
        {traces.length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground" data-testid="ai-traces-empty">Вызовов пока не было — записи появятся после первых ответов ИИ.</p>
        ) : (
          <div tabIndex={0} role="region" aria-label="Журнал трассировки: таблица вызовов ИИ" className="overflow-x-auto" data-testid="ai-traces-list">
            <table className="w-full min-w-[640px] text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-border text-left">
                  <th scope="col" className="py-2 pr-3 font-medium">Время</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Сотрудник</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Провайдер / модель</th>
                  <th scope="col" className="py-2 pr-3 font-medium">БЗ</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Токены</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Задержка</th>
                  <th scope="col" className="py-2 font-medium">Статус</th>
                </tr>
              </thead>
              <tbody>
                {traces.slice(0, 50).map((t) => (
                  <tr key={t.id} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3 whitespace-nowrap">{fmtTime(t.ts)}</td>
                    <td className="py-2 pr-3">{t.agentId ?? "—"}</td>
                    <td className="py-2 pr-3">
                      {t.provider ?? "—"}
                      {t.model ? <span className="block text-muted-foreground">{t.model}</span> : null}
                      {t.fallback ? <span className="block text-muted-foreground">резервный провайдер</span> : null}
                    </td>
                    <td className="py-2 pr-3">{t.sourceIds.length ? t.sourceIds.join(", ") : "—"}</td>
                    <td className="py-2 pr-3">{t.status === "success" ? fmtNum(t.totalTokens) : "—"}</td>
                    <td className="py-2 pr-3">{t.latencyMs} мс</td>
                    <td className="py-2">
                      {t.status === "success" ? (
                        <Badge>Успех</Badge>
                      ) : t.status === "quota_exceeded" ? (
                        <Badge>Лимит → человек</Badge>
                      ) : (
                        <Badge title={t.error ?? ""}>Ошибка</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
