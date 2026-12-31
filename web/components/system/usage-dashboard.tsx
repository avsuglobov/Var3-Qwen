"use client";

import { useEffect, useState } from "react";
import { Gauge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Волна 2 (Шаг 8): дашборд потребления воркспейса в «Настройки → Тариф и данные» — сутки и
 * календарный месяц (запросы к LLM, входные/выходные/итог токены), активные диалоги, лиды и
 * AI-сотрудники против лимитов тарифа. Полосы доли лимита — текстом и шириной (не только
 * цветом), 100% помечается словом «достигнут». Настройки: порог предупреждения (50–95%)
 * и политика при 100% (handoff — диалоги менеджеру / pause — пауза автоответов).
 */

interface UsageMetric {
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  percent: number;
}

interface UsageSummary {
  plan: string;
  limits: {
    llmRequestsPerDay: number;
    llmTokensPerDay: number;
    dialogs: number;
    leads: number;
    agents: number;
  };
  day: UsageMetric;
  month: UsageMetric;
  counts: { dialogs: UsageMetric; leads: UsageMetric; agents: UsageMetric };
  settings: { warnPercent: number; policy: "handoff" | "pause" };
  limitReached: boolean;
}

const fmt = (n: number): string => new Intl.NumberFormat("ru-RU").format(n);

function Bar({ label, value, limit, unit }: { label: string; value: number; limit: number; unit: string }): React.ReactElement {
  const percent = limit > 0 ? Math.min(100, Math.round((value / limit) * 100)) : 0;
  const over = value >= limit && limit > 0;
  return (
    <div className="min-w-0" data-testid="usage-bar" data-label={label} data-over={over ? "true" : "false"}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-[13px] font-medium text-foreground">{label}</span>
        <span className={cn("text-xs", over ? "text-critical dark:text-foreground" : "text-muted-foreground")} data-testid="usage-value">
          {fmt(value)} из {fmt(limit)} {unit} · {percent}%
          {over ? " · достигнут" : ""}
        </span>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-chip bg-muted" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={`${label}: ${percent}% лимита`}>
        <div className={cn("h-full rounded-chip", over ? "bg-critical" : "bg-primary")} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function UsageDashboard() {
  const [data, setData] = useState<UsageSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [warnPercent, setWarnPercent] = useState(80);
  const [policy, setPolicy] = useState<"handoff" | "pause">("handoff");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/billing/usage", { headers: { "content-type": "application/json" } })
      .then(async (res) => {
        if (!res.ok) throw new Error("Не удалось получить данные потребления");
        return (await res.json()) as UsageSummary;
      })
      .then((d) => {
        setData(d);
        setWarnPercent(d.settings.warnPercent);
        setPolicy(d.settings.policy);
      })
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : "Неизвестная ошибка"));
  }, []);

  const save = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/billing/usage", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ warnPercent, policy })
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Не удалось сохранить настройки потребления");
      setDirty(false);
      setFeedback("Настройки потребления сохранены — уведомления приходят в колокольчик администратора без дублей.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
    } finally {
      setSaving(false);
    }
  };

  const policyButton = (id: "handoff" | "pause", label: string) => (
    <button
      type="button"
      aria-pressed={policy === id}
      data-testid={`usage-policy-${id}`}
      onClick={() => {
        setPolicy(id);
        setDirty(true);
      }}
      className={cn(
        "transition-ui inline-flex h-11 min-h-11 items-center rounded-chip border px-3 text-[13px] font-medium",
        policy === id ? "border-ring bg-accent-soft text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4" data-testid="usage-dashboard">
      <div className="flex items-center gap-2">
        <Gauge className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <h3 className="text-sm font-semibold text-foreground">Потребление и лимиты тарифа</h3>
        {data ? <span className="text-xs text-muted-foreground">план: {data.plan}</span> : null}
      </div>
      {loadError ? (
        <p className="text-xs font-medium text-critical-text" role="alert" data-testid="usage-error">
          {loadError}
        </p>
      ) : !data ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <>
          {data.limitReached ? (
            <p className="rounded-sm border border-critical/40 bg-card px-3 py-2 text-[13px] text-critical dark:text-foreground" role="status" data-testid="usage-limit-reached">
              Суточный лимит тарифа достигнут: {data.settings.policy === "pause" ? "автоответы приостановлены" : "новые диалоги передаются менеджеру"}. Лимиты сбрасываются в начале суток.
            </p>
          ) : null}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3" data-testid="usage-day">
              <p className="text-xs font-medium text-muted-foreground-strong">Сутки (сбрасываются в начале дня)</p>
              <Bar label="Запросы к LLM" value={data.day.requests} limit={data.limits.llmRequestsPerDay} unit="" />
              <Bar label="Входные токены" value={data.day.promptTokens} limit={data.limits.llmTokensPerDay} unit="" />
              <Bar label="Выходные токены" value={data.day.completionTokens} limit={data.limits.llmTokensPerDay} unit="" />
              <Bar label="Итого токенов" value={data.day.totalTokens} limit={data.limits.llmTokensPerDay} unit="" />
            </div>
            <div className="space-y-3" data-testid="usage-month">
              <p className="text-xs font-medium text-muted-foreground-strong">Текущий календарный месяц</p>
              <Bar label="Запросы к LLM (месяц)" value={data.month.requests} limit={data.limits.llmRequestsPerDay * 30} unit="" />
              <Bar label="Токены (месяц)" value={data.month.totalTokens} limit={data.limits.llmTokensPerDay * 30} unit="" />
              <Bar label="Активные диалоги" value={data.counts.dialogs.requests} limit={data.limits.dialogs} unit="" />
              <Bar label="Лиды в CRM" value={data.counts.leads.requests} limit={data.limits.leads} unit="" />
              <Bar label="AI-сотрудники" value={data.counts.agents.requests} limit={data.limits.agents} unit="" />
            </div>
          </div>

          <div className="space-y-2 rounded-card bg-muted px-3 py-3" data-testid="usage-settings">
            <p className="text-[13px] font-medium text-foreground">Пороги предупреждений и политика при 100%</p>
            <p className="text-xs text-muted-foreground">
              При достижении порога и 100% лимита — уведомление в колокольчик администратора воркспейса (без дублей за сутки). При 100%:
              handoff — новые ответы ИИ переводят диалог «Требует человека», pause — автоответы приостанавливаются.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-[13px] text-foreground">
                Порог предупреждения, %
                <input
                  type="number"
                  min={50}
                  max={95}
                  value={warnPercent}
                  onChange={(e) => {
                    setWarnPercent(Number(e.target.value));
                    setDirty(true);
                  }}
                  data-testid="usage-warn"
                  className="h-11 min-h-11 w-20 rounded-sm border border-input bg-card px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                />
              </label>
              <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label="Политика при достижении 100% лимита">
                {policyButton("handoff", "Диалоги менеджеру (handoff)")}
                {policyButton("pause", "Пауза автоответов (pause)")}
              </div>
              <Button size="sm" className="h-11 min-h-11" onClick={() => void save()} disabled={saving || !dirty} data-testid="usage-save">
                Сохранить
              </Button>
            </div>
          </div>
        </>
      )}
      {feedback ? (
        <p className="text-xs text-status" role="status" data-testid="usage-feedback">
          {feedback}
        </p>
      ) : null}
      {error ? (
        <p className="text-xs text-critical" role="alert" data-testid="usage-save-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
