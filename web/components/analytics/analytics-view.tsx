"use client";

import { AlertTriangle, RefreshCw, Send } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/state";
import { requestAiReply } from "@/lib/ai-client";
import { formatLocalHM } from "@/lib/clock";
import { analyticsKpis, dialogReview, reviewIsOk } from "@/lib/selectors/analytics";
import { MODE_META } from "@/lib/selectors/dialogs";
import { managerActivity, salesConversions, salesFunnel } from "@/lib/selectors/sales";
import { useAgents, useCsatStats, useReportsSettings, useSendReportNow, useSetReportInterval } from "@/lib/api/hooks";
import { funnelBarTone } from "@/lib/selectors/sales";
import { nowTime } from "@/lib/selectors/dialogs";
import { PercentWithSample } from "@/components/analytics/percent-with-sample";
import { AiEffectivenessSection } from "@/components/analytics/ai-effectiveness";
import { useConversations, useLeads } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

interface ChatMsg {
  from: "ai" | "human";
  text: string;
  meta: string;
}

/**
 * Раздел «Аналитика» (этап 3, группа 7) — чат «Вопрос руководителю» (bindChat прототипа).
 * Этап 7: KPI пересчитываются из данных приложения по правилам согласования (analyticsKpis),
 * кнопка «Пересчитать» обновляет данные и показывает время пересчёта. Этап 16: ответы чата
 * идут через серверный маршрут /api/ai/reply — при настроенном провайдере отвечает LLM
 * (метка модели), без него — честная ошибка, демо-подмены нет. Этап 33: «Разбор диалогов»
 * и «Качество цепочки» — по реальным диалогам хранилища (dialogReview), детерминированные
 * правила скрипта без LLM; бейдж «Демо» снят.
 */
export function AnalyticsView() {
  const leadsQ = useLeads();
  const convsQ = useConversations();
  const agentsQ = useAgents();
  const reportsQ = useReportsSettings();
  const csatQ = useCsatStats();
  const setInterval_ = useSetReportInterval();
  const sendReport = useSendReportNow();
  const [reportMsg, setReportMsg] = useState<{ text: string; kind: "status" | "alert" }>({ text: "", kind: "status" });
  const [messages, setMessages] = useState<ChatMsg[]>([
    { from: "ai", text: "Готов разобрать любой диалог или посчитать метрику качества (демо).", meta: "AI-РОП" }
  ]);
  const [value, setValue] = useState("");
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Лента прокручена к последнему сообщению (как chat-scroll прототипа)
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, typing]);

  const loading = leadsQ.isPending || convsQ.isPending;
  const dataError = leadsQ.isError ? leadsQ.error : convsQ.isError ? convsQ.error : null;

  /** «Пересчитать»: свежие данные из хранилища + время пересчёта и объём выборки. */
  const recalc = async (): Promise<void> => {
    setFeedback(null);
    const [l, c] = await Promise.all([leadsQ.refetch(), convsQ.refetch()]);
    setFeedback(`Пересчитано в ${formatLocalHM(nowTime())} — лидов: ${l.data?.length ?? 0}, диалогов: ${c.data?.length ?? 0}`);
  };

  const send = (): void => {
    const text = value.trim();
    if (!text) return;
    setError(null);
    setMessages((prev) => [...prev, { from: "human", text, meta: "Вы" }]);
    setValue("");
    setTyping(true);
    requestAiReply({ scope: "boss", message: text })
      .then((r) => {
        setTyping(false);
        setMessages((prev) => [
          ...prev,
          { from: "ai", text: r.text, meta: `AI-РОП · ${r.model ?? r.provider ?? "LLM"}` }
        ]);
      })
      .catch((e: Error) => {
        setTyping(false);
        setMessages((prev) => [
          ...prev,
          { from: "ai", text: e.message || "Сервис ИИ недоступен — попробуйте ещё раз.", meta: "AI-РОП · ошибка" }
        ]);
      });
  };

  if (loading) {
    return (
      <div className="min-w-0 space-y-6" aria-busy="true" aria-label="Загрузка аналитики">
        <Header onRecalc={() => undefined} />
        <div className="grid min-w-0 gap-4 md:grid-cols-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      </div>
    );
  }
  if (dataError) {
    return (
      <div className="min-w-0 space-y-6">
        <Header onRecalc={() => undefined} />
        <ErrorState message={dataError.message} onRetry={() => { void leadsQ.refetch(); void convsQ.refetch(); }} />
      </div>
    );
  }

  const leads = leadsQ.data ?? [];
  const convs = convsQ.data ?? [];
  const review = dialogReview(convs);
  const kpis = analyticsKpis(review, leads);

  return (
    <div className="min-w-0 space-y-6">
      <Header onRecalc={() => void recalc()} />

      {feedback ? (
        <p role="status" aria-live="polite" className="text-[13px]" data-testid="analytics-feedback">
          {feedback}
        </p>
      ) : null}

      <div className="grid min-w-0 gap-4 md:grid-cols-3">
        <Kpi label="Качество цепочки" hint="Доля диалогов без нарушений скрипта (по реальным диалогам)" testId="analytics-kpi-quality" value={
          /* Честный процент: рядом — размер выборки, при малой выборке — пометка «мало данных». */
          <PercentWithSample percent={kpis.qualityPercent} sample={kpis.qualitySample} unit={["диалог", "диалога", "диалогов"]} className="text-2xl leading-tight" testId="analytics-kpi-quality-value" />
        } />
        <Kpi label="Нарушений скрипта" hint="Диалоги с нарушением — правила в строках разбора ниже" testId="analytics-kpi-violations" value={String(kpis.violations)} />
        <Kpi label="Эскалаций к человеку" hint="Лиды с пометкой «Эскалация» (правило согласования)" testId="analytics-kpi-escalations" value={String(kpis.escalations)} />
      </div>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card soft>
          <CardContent>
            <div className="mb-3 flex min-w-0 items-center justify-between gap-2">
              <h2 className="section-label">Разбор диалогов</h2>
              {/* Этап 33: разбор по реальным диалогам хранилища — бейдж «Демо» снят */}
              <span className="text-xs text-muted-foreground" data-testid="analytics-review-count">{review.length}</span>
            </div>
            {review.length === 0 ? (
              <div tabIndex={0} role="region" aria-label="Разбор диалогов: горизонтальная таблица" className="min-w-0 overflow-x-auto">
                <p className="py-6 text-center text-sm text-muted-foreground">Пока пусто. Разбор появится после первых обращений клиентов по каналам.</p>
              </div>
            ) : (
            <div tabIndex={0} role="region" aria-label="Разбор диалогов: горизонтальная таблица" className="min-w-0 overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-sm" data-testid="analytics-review">
                <thead>
                  <tr className="border-b border-border text-[13px] text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Диалог</th>
                    <th className="py-2 pr-3 font-medium">Клиент</th>
                    <th className="py-2 pr-3 font-medium">Режим</th>
                    <th className="py-2 font-medium">Нарушение</th>
                  </tr>
                </thead>
                <tbody>
                  {review.map((r) => (
                    <tr key={r.id} className="border-b border-border last:border-b-0" data-testid="analytics-row" data-conv={r.id}>
                      <td className="py-2.5 pr-3 font-data text-xs">{r.id}</td>
                      <td className="py-2.5 pr-3">{r.contact}</td>
                      <td className="py-2.5 pr-3">
                        <span className={cn("inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-xs", MODE_META[r.mode].chipClass)}>
                          {MODE_META[r.mode].dotClass ? <span className={cn("size-1.5 rounded-full", MODE_META[r.mode].dotClass)} aria-hidden /> : null}
                          {MODE_META[r.mode].label}
                        </span>
                      </td>
                      <td className="py-2.5">
                        {reviewIsOk(r) ? (
                          <Badge variant="outline" className="text-xs">
                            <span className="size-1.5 rounded-full bg-status" aria-hidden />
                            ОК
                          </Badge>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <Badge variant="outline" className="text-xs">
                              <span className="size-1.5 rounded-full bg-critical" aria-hidden />
                              Нарушение
                            </Badge>
                            <span className="text-xs" data-testid="analytics-row-violations">{r.violations.join(" · ")}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
            <p className="mt-2 text-xs text-muted-foreground">Правила скрипта: сотрудник отвечает на последнее сообщение клиента; на вопрос клиента есть встречный вопрос; клиент не пишет 2+ сообщения подряд без ответа. Имена менеджеров в диалогах не хранятся — разбор по диалогам, режим — кто отвечает сейчас.</p>
          </CardContent>
        </Card>

        <Card soft>
          <CardContent>
            <h2 className="section-label mb-3">Вопрос руководителю</h2>
            <div className="flex flex-col overflow-hidden rounded-sm border border-border">
              <div ref={listRef} role="log" aria-live="polite" aria-relevant="additions text" aria-atomic="false" className="flex h-64 flex-col gap-2.5 overflow-y-auto p-3" data-testid="rop-chat">
                {messages.map((m, i) => (
                  <div
                    key={i}
                    className={cn(
                      "max-w-[85%] rounded-chip px-3 py-2 text-[13px]",
                      m.from === "ai" ? "self-start border border-border bg-card" : "self-end bg-primary text-primary-foreground"
                    )}
                    data-testid={m.from === "ai" ? "rop-msg-ai" : "rop-msg-human"}
                  >
                    {m.text}
                    <div className={cn("mt-0.5 text-xs", m.from === "ai" ? "text-muted-foreground" : "text-primary-foreground/80")}>
                      {m.meta}
                    </div>
                  </div>
                ))}
                {typing ? (
                  <div className="self-start px-3 py-2 text-[12px] text-muted-foreground" data-testid="rop-typing" role="status">
                    AI-РОП печатает…
                  </div>
                ) : null}
              </div>
              <div className="flex items-center gap-2 border-t border-border p-2.5">
                <input
                  value={value}
                  onChange={(e) => { setValue(e.target.value); if (error) setError(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); send(); } }}
                  placeholder="Спросите AI-РОП…"
                  aria-label="Сообщение AI-РОП"
                  className="h-9 min-w-0 flex-1 rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                  data-testid="rop-input"
                />
                <Button size="sm" onClick={send} aria-label="Отправить" data-testid="rop-send">
                  <Send className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
            {error ? (
              <p role="alert" aria-live="polite" className="mt-2 text-[13px] text-destructive" data-testid="rop-error">
                {error}
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <SalesSection leads={leads} convs={convsQ.data ?? []} agents={agentsQ.data ?? []} />
      {/* Волна 4 (Шаг 16): метрики эффективности ИИ — FRT, передачи, конверсия в запись, CSAT */}
      <AiEffectivenessSection />
      <CsatSection stats={csatQ.data} isLoading={csatQ.isPending} error={csatQ.isError ? csatQ.error.message : null} onRetry={() => void csatQ.refetch()} />
      <ReportsSection
        reports={reportsQ.data}
        isLoading={reportsQ.isPending}
        onInterval={(h) => setInterval_.mutate(h, { onSuccess: () => setReportMsg({ text: h === 0 ? "Периодическая отправка выключена" : h === 24 ? "Отчёт будет отправляться ежедневно (если настроен SMTP)" : "Отчёт будет отправляться еженедельно (если настроен SMTP)", kind: "status" }), onError: (e) => setReportMsg({ text: e.message, kind: "alert" }) })}
        onSend={() => sendReport.mutate(undefined, { onSuccess: (d) => setReportMsg({ text: d.message, kind: d.ok ? "status" : "alert" }), onError: (e) => setReportMsg({ text: e.message, kind: "alert" }) })}
        feedback={reportMsg}
      />
    </div>
  );
}

/* ------------------------------------------------------------ Продажи (этап 25) */

/** Полоса воронки: доля от максимальной стадии, подписи стадий и стоимости. */
function SalesSection({ leads, convs, agents }: { leads: ReturnType<typeof useLeads>["data"]; convs: NonNullable<ReturnType<typeof useConversations>["data"]>; agents: NonNullable<ReturnType<typeof useAgents>["data"]> }) {
  const funnel = salesFunnel(leads ?? []);
  const conv = salesConversions(leads ?? []);
  const activity = managerActivity(leads ?? [], convs, agents);
  const maxCount = Math.max(1, ...funnel.map((f) => f.count));
  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[1fr_1.2fr]">
      <Card soft>
        <CardContent>
          <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 className="section-label">Воронка продаж и конверсии</h2>
            {/* Этап 25: выгрузки CSV/XLSX — ссылки на /api/export/[collection] (менеджер и выше), скачивание с сессией */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground" data-testid="sales-export">
              <span>Экспорт:</span>
              {([["leads", "Лиды"], ["crm", "CRM"], ["tasks", "Задачи"], ["dialogs", "Диалоги"]] as const).map(([slug, label]) => (
                <span key={slug} className="inline-flex items-center gap-1">
                  <a className="transition-ui inline-flex min-h-6 items-center underline decoration-dotted hover:text-foreground" href={`/api/export/${slug}?format=csv`} download data-testid={`sales-export-${slug}-csv`}>{label} CSV</a>
                  <span aria-hidden>·</span>
                  {/* Зона нажатия ≥24px (этап 9 «Тёплой редакции», находка аудита) — как у CSV-ссылок рядом. */}
                  <a className="transition-ui inline-flex min-h-6 items-center underline decoration-dotted hover:text-foreground" href={`/api/export/${slug}?format=xlsx`} download data-testid={`sales-export-${slug}-xlsx`}>XLSX</a>
                </span>
              ))}
            </div>
          </div>
          <div className="space-y-2" data-testid="sales-funnel">
            {funnel.map((f) => (
              <div key={f.stageId} className="flex items-center gap-2.5">
                <span className="w-24 shrink-0 text-[12.5px]">{f.name}</span>
                <div className="h-5 min-w-0 flex-1 rounded-sm bg-muted/40" aria-hidden>
                  <div className={cn("h-5 rounded-sm", funnelBarTone(f.stageId) === "accent" ? "bg-accent" : "bg-muted-foreground/50")} style={{ width: `${Math.round((f.count / maxCount) * 100)}%` }} />
                </div>
                <span className="w-28 shrink-0 text-right text-xs text-muted-foreground" data-testid={`sales-funnel-${f.stageId}`}>
                  {f.count}{f.value !== null ? ` · ${f.value.toLocaleString("ru-RU")}` : ""}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-3.5 grid grid-cols-3 gap-2 border-t border-border pt-3" data-testid="sales-conversions">
            {conv.map((c) => (
              <div key={c.label} className="min-w-0">
                <div className="text-xs text-muted-foreground">{c.label}</div>
                {/* Честный процент: рядом — размер выборки, при малой выборке — пометка «мало данных». */}
                <div data-testid={`sales-conv-${c.label.split(" ")[0]}`}>
                  <PercentWithSample percent={c.percent} sample={c.sample} unit={["лид", "лида", "лидов"]} className="text-lg font-semibold" />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Конверсии — по текущей позиции лидов в воронке (лид, откатившийся назад, считается на своей стадии).</p>
        </CardContent>
      </Card>
      <Card soft>
        <CardContent>
          <h2 className="section-label mb-3">Активность менеджеров</h2>
          <div tabIndex={0} role="region" aria-label="Активность менеджеров: горизонтальная таблица" className="min-w-0 overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm" data-testid="sales-activity">
              <thead>
                <tr className="border-b border-border text-[13px] text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Агент-канал</th>
                  <th className="py-2 pr-3 font-medium">Роль</th>
                  <th className="py-2 pr-3 font-medium">Диалогов</th>
                  <th className="py-2 pr-3 font-medium">Ответов человека</th>
                  <th className="py-2 font-medium">Лидов</th>
                </tr>
              </thead>
              <tbody>
                {activity.map((a) => (
                  <tr key={a.agent} className="border-b border-border last:border-b-0" data-testid="sales-activity-row">
                    <td className="py-2.5 pr-3">{a.agent}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">{a.role}</td>
                    <td className="py-2.5 pr-3 text-xs">{a.dialogs}</td>
                    <td className="py-2.5 pr-3 text-xs">{a.humanReplies}</td>
                    <td className="py-2.5 text-xs">{a.leads}</td>
                  </tr>
                ))}
                {activity.length === 0 ? (
                  <tr><td colSpan={5} className="py-3 text-muted-foreground">Пока пусто. Активность появится после настройки каналов</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Имя конкретного менеджера в сообщениях не хранится (роли: клиент/AI/человек), поэтому активность сводится по агентам-каналам; «ответы человека» — объём, обработанный сотрудниками.</p>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------ Качество обслуживания — CSAT (Волна 3, Шаг 9) */

/**
 * Карточка «Качество обслуживания (CSAT)»: средний балл и доля положительных оценок по
 * воркспейсу + разбивка по каждому AI-сотруднику и менеджерам. Данные — заявки оценки
 * закрытых диалогов (GET /api/analytics/csat); без оценок — честное «пока нет», нули
 * не выдумываются.
 */
function CsatSection({ stats, isLoading, error, onRetry }: {
  stats?: { requests: number; rated: number; avgScore: number | null; positivePercent: number | null; groups: Array<{ label: string; requests: number; rated: number; avgScore: number | null; positivePercent: number | null }> };
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <Card soft>
      <CardContent>
        <h2 className="section-label mb-3">Качество обслуживания (CSAT)</h2>
        {isLoading ? (
          <p className="text-[13px] text-muted-foreground" aria-busy="true" data-testid="csat-loading">Загрузка оценок…</p>
        ) : error ? (
          <ErrorState message={error} onRetry={onRetry} />
        ) : (
          <>
            <div className="grid min-w-0 gap-4 sm:grid-cols-3" data-testid="csat-kpis">
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Средний балл</div>
                <div className="font-heading mt-1 text-[26px] font-medium leading-none" data-testid="csat-avg">
                  {stats && stats.avgScore !== null ? stats.avgScore.toFixed(1) : "—"}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">из 5 (звёзды/👍 в виджете и Telegram)</p>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Положительных оценок</div>
                <div className="font-heading mt-1 text-[26px] font-medium leading-none" data-testid="csat-positive">
                  {stats && stats.positivePercent !== null ? `${stats.positivePercent}%` : "—"}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">оценка 4 или 5 считается положительной</p>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Оценок получено</div>
                <div className="font-heading mt-1 text-[26px] font-medium leading-none" data-testid="csat-rated">
                  {stats ? `${stats.rated}${stats.requests > 0 ? ` из ${stats.requests}` : ""}` : "—"}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">запрос оценки приходит клиенту при закрытии диалога</p>
              </div>
            </div>
            {stats && stats.groups.length > 0 ? (
              <div tabIndex={0} role="region" aria-label="Оценки CSAT по сотрудникам: горизонтальная таблица" data-testid="analytics-csat-groups-wrap" className="mt-4 min-w-0 overflow-x-auto border-t border-border pt-3">
                <table className="w-full min-w-[420px] text-left text-sm" data-testid="csat-groups">
                  <thead>
                    <tr className="border-b border-border text-[13px] text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Сотрудник / менеджеры</th>
                      <th className="py-2 pr-3 font-medium">Закрыто диалогов</th>
                      <th className="py-2 pr-3 font-medium">Оценок</th>
                      <th className="py-2 pr-3 font-medium">Средний балл</th>
                      <th className="py-2 font-medium">Положительных</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.groups.map((g) => (
                      <tr key={g.label} className="border-b border-border last:border-b-0" data-testid="csat-group-row" data-label={g.label}>
                        <td className="py-2.5 pr-3">{g.label}</td>
                        <td className="py-2.5 pr-3 text-xs">{g.requests}</td>
                        <td className="py-2.5 pr-3 text-xs">{g.rated}</td>
                        <td className="py-2.5 pr-3 text-xs">{g.avgScore !== null ? g.avgScore.toFixed(1) : "—"}</td>
                        <td className="py-2.5 text-xs">{g.positivePercent !== null ? `${g.positivePercent}%` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground" data-testid="csat-empty">
                Оценок пока нет — клиент получает запрос оценки, когда менеджер закрывает диалог («Обработано»): звёзды в веб-виджете, кнопки 👍/👎 в Telegram, ссылка /rate в мессенджерах.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------ Отчёт на email (этап 25) */

const INTERVALS: ReadonlyArray<{ h: 0 | 24 | 168; label: string }> = [
  { h: 0, label: "Выкл" },
  { h: 24, label: "Ежедневно" },
  { h: 168, label: "Еженедельно" }
];

/** Секция «Отчёт на email»: интервал периодической отправки + «Отправить сейчас» + ошибка. */
function ReportsSection({ reports, isLoading, onInterval, onSend, feedback }: {
  reports?: { intervalHours: number; lastSentAt: number | null; lastError: { message: string; at: number } | null };
  isLoading: boolean;
  onInterval: (h: 0 | 24 | 168) => void;
  onSend: () => void;
  feedback: { text: string; kind: "status" | "alert" };
}) {
  if (isLoading || !reports) {
    return (
      <Card soft>
        <CardContent>
          <h2 className="section-label mb-2">Отчёт на email</h2>
          <p className="text-[13px] text-muted-foreground" aria-busy="true">Загрузка настроек отчёта…</p>
        </CardContent>
      </Card>
    );
  }
  const sent = reports.lastSentAt ? new Date(reports.lastSentAt).toLocaleString("ru-RU") : null;
  return (
    <Card soft>
      <CardContent>
        <h2 className="section-label mb-3">Отчёт на email</h2>
        <div className="flex flex-wrap items-center gap-2" data-testid="reports-controls">
          {INTERVALS.map((i) => (
            <Button key={i.h} size="sm" variant={reports.intervalHours === i.h ? "default" : "secondary"} aria-pressed={reports.intervalHours === i.h} data-testid={`report-interval-${i.h}`} onClick={() => onInterval(i.h)}>
              {i.label}
            </Button>
          ))}
          <Button size="sm" variant="secondary" data-testid="report-send-now" onClick={onSend}>
            Отправить сейчас
          </Button>
        </div>
        <p className="mt-2 text-[12px] text-muted-foreground" data-testid="reports-state">
          {reports.intervalHours === 0
            ? "Периодическая отправка выключена — отчёт доступен кнопкой «Отправить сейчас»."
            : reports.intervalHours === 24
              ? "Отчёт отправляется раз в 24 часа (получатели — как в SMTP-настройках уведомлений)."
              : "Отчёт отправляется раз в 7 дней (получатели — как в SMTP-настройках уведомлений)."}
          {sent ? ` Последняя отправка: ${sent}.` : ""}
        </p>
        {reports.lastError ? (
          <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-[12px]" data-testid="reports-lasterror">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-critical" aria-hidden />
            <span>{reports.lastError.message}</span>
          </p>
        ) : null}
        {feedback.text ? (
          <p role={feedback.kind === "alert" ? "alert" : "status"} className={cn("mt-1.5 text-[12px]", feedback.kind === "alert" ? "text-destructive" : "text-muted-foreground")} data-testid="reports-feedback">
            {feedback.text}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Kpi({ label, hint, testId, value }: { label: string; hint: string; testId: string; value: ReactNode }) {
  return (
    // Без карточки (правка приёмки п.4): число прямо на фоне, как у KPI «Обзора».
    <div className="flex min-w-0 flex-col">
      <div className="section-label">{label}</div>
      <div className="font-heading mt-2 text-[30px] font-medium leading-none lg:text-[40px]" data-testid={testId}>
        {value}
      </div>
      <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

/** Шапка с кнопкой «Пересчитать» (в прототипе «скоро», с этапа 7 — настоящее действие). */
function Header({ onRecalc }: { onRecalc: () => void }) {
  return (
    <PageHeader
      title="Аналитика"
      description="Разбор диалогов и оценка качества цепочки"
      actions={
        <Button onClick={onRecalc} data-testid="analytics-recalc">
          <RefreshCw className="size-4" aria-hidden />
          Пересчитать
        </Button>
      }
    />
  );
}
