"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/state";
import { Button } from "@/components/ui/button";
import { PercentWithSample } from "@/components/analytics/percent-with-sample";
import { useAiAnalytics } from "@/lib/api/hooks";
import { AI_PERIODS, type AiPeriodDays } from "@/lib/selectors/ai-analytics";
import { cn } from "@/lib/utils";

/**
 * Карточка «Эффективность ИИ» раздела «Аналитика» (Волна 4, Шаг 16): метрики по реальным
 * данным хранилища — GET /api/analytics/ai (чистая функция aiEffectiveness):
 *  — FRT (время первого ответа) ИИ и человека — медиана и среднее, минут, с размером
 *    выборки (демо-сообщения без даты честно исключены, не выдуманы);
 *  — доля передач человеку и конверсия диалога в онлайн-запись (bookSlot) — рядом sample;
 *  — динамика CSAT по дням и разбивка по AI-сотрудникам.
 * Фильтр периода — 7 дней / 30 дней / всё; периодная выборка учитывает только записи
 * с метками времени, данные без меток показываются в режиме «Всё».
 */
export function AiEffectivenessSection() {
  const [days, setDays] = useState<AiPeriodDays>(7);
  const q = useAiAnalytics(days);

  return (
    <Card soft>
      <CardContent>
        <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
          <h2 className="section-label">Эффективность ИИ</h2>
          <div className="flex flex-wrap items-center gap-2" data-testid="ai-eff-periods">
            {AI_PERIODS.map((p) => (
              <Button
                key={p.days}
                size="sm"
                variant={days === p.days ? "default" : "secondary"}
                aria-pressed={days === p.days}
                data-testid={`ai-eff-period-${p.days === 0 ? "all" : p.days}`}
                onClick={() => setDays(p.days)}
              >
                {p.label}
              </Button>
            ))}
          </div>
        </div>
        {q.isPending ? (
          <p className="text-[13px] text-muted-foreground" aria-busy="true" data-testid="ai-eff-loading">
            Считаем метрики…
          </p>
        ) : q.isError ? (
          <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />
        ) : (
          <>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="ai-eff-kpis">
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">FRT ИИ (медиана)</div>
                <div className="font-heading mt-1 text-[24px] font-medium leading-none" data-testid="ai-eff-frt-ai">
                  {q.data.frt.ai.medianMin !== null ? `${q.data.frt.ai.medianMin} мин` : "—"}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {q.data.frt.ai.sample > 0 ? `среднее ${q.data.frt.ai.avgMin} мин · диалогов: ${q.data.frt.ai.sample}` : "нет сообщений с датой и временем"}
                </p>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">FRT человека (медиана)</div>
                <div className="font-heading mt-1 text-[24px] font-medium leading-none" data-testid="ai-eff-frt-human">
                  {q.data.frt.human.medianMin !== null ? `${q.data.frt.human.medianMin} мин` : "—"}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {q.data.frt.human.sample > 0 ? `среднее ${q.data.frt.human.avgMin} мин · диалогов: ${q.data.frt.human.sample}` : "нет сообщений с датой и временем"}
                </p>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Передано человеку</div>
                <div data-testid="ai-eff-handoff">
                  <PercentWithSample percent={q.data.handoffPercent} sample={q.data.handoffSample} unit={["диалог", "диалога", "диалогов"]} className="text-[24px] font-medium leading-none" />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">диалоги ИИ, где после ответа ИИ ответил человек</p>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Завершился записью</div>
                <div data-testid="ai-eff-booking">
                  <PercentWithSample percent={q.data.bookingPercent} sample={q.data.bookingSample} unit={["диалог", "диалога", "диалогов"]} className="text-[24px] font-medium leading-none" />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">записей: {q.data.bookings} (инструмент bookSlot)</p>
              </div>
            </div>

            <div className="mt-4 border-t border-border pt-3">
              <div className="mb-2 text-xs text-muted-foreground">Динамика CSAT по дням (средний балл)</div>
              {q.data.csatByDay.length === 0 ? (
                <p className="text-xs text-muted-foreground" data-testid="ai-eff-csat-empty">Оценок в периоде нет.</p>
              ) : (
                <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1.5" data-testid="ai-eff-csat-days">
                  {q.data.csatByDay.map((p) => (
                    <span key={p.day} className="inline-flex items-center gap-1.5 text-xs" data-testid="ai-eff-csat-day" data-day={p.day}>
                      <span className={cn("size-1.5 rounded-full", p.avg !== null && p.avg >= 4 ? "bg-status" : "bg-critical")} aria-hidden />
                      {p.day.slice(5)} · {p.avg!.toFixed(1)} ({p.rated})
                    </span>
                  ))}
                </div>
              )}
            </div>

            {q.data.byAgent.length > 0 ? (
              <div role="region" aria-label="Эффективность ИИ: таблица по AI-сотрудникам" tabIndex={0} className="mt-4 min-w-0 overflow-x-auto border-t border-border pt-3">
                <table className="w-full min-w-[520px] text-left text-sm" data-testid="ai-eff-agents">
                  <thead>
                    <tr className="border-b border-border text-[13px] text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">AI-сотрудник</th>
                      <th className="py-2 pr-3 font-medium">Диалогов</th>
                      <th className="py-2 pr-3 font-medium">Ответов ИИ</th>
                      <th className="py-2 pr-3 font-medium">Передано</th>
                      <th className="py-2 pr-3 font-medium">Записей</th>
                      <th className="py-2 font-medium">CSAT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {q.data.byAgent.map((r) => (
                      <tr key={r.label} className="border-b border-border last:border-b-0" data-testid="ai-eff-agent-row" data-label={r.label}>
                        <td className="py-2.5 pr-3">{r.label}</td>
                        <td className="py-2.5 pr-3 text-xs">{r.dialogs}</td>
                        <td className="py-2.5 pr-3 text-xs">{r.aiReplies}</td>
                        <td className="py-2.5 pr-3 text-xs">{r.handoffs}</td>
                        <td className="py-2.5 pr-3 text-xs">{r.bookings}</td>
                        <td className="py-2.5 text-xs">{r.csatAvg !== null ? `${r.csatAvg.toFixed(1)} (${r.csatRated})` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground" data-testid="ai-eff-agents-empty">
                Диалогов в периоде нет — метрики появятся после первых обращений клиентов по каналам.
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              FRT считается по сообщениям с датой и временем; записи без меток (демо-данные) учитываются только в режиме «Всё». Все проценты показываются с объёмом выборки.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
