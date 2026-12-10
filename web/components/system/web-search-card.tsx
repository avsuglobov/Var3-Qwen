"use client";

import { useEffect, useState } from "react";
import { Globe } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Статус веб-поиска воркспейса (часть ответа GET /api/ai/status; локальный тип — общий хук useAiStatus не расширяется). */
interface WebSearchStatusView {
  webSearch: { provider: "serper" | "tavily" | "duckduckgo"; apiKeyMask: string | null; num: number } | null;
}

/** Читает блок веб-поиска из /api/ai/status (прямым fetch — как routing-hooks, свой маршрут). */
const useWebSearchStatus = () =>
  useQuery({
    queryKey: ["ai-status-websearch"],
    queryFn: async (): Promise<WebSearchStatusView> => {
      const res = await fetch("/api/ai/status", { headers: { "content-type": "application/json" } });
      if (!res.ok) throw new Error("Не удалось получить статус веб-поиска");
      return (await res.json()) as WebSearchStatusView;
    }
  });

/**
 * Волна 1 (Шаг 4): карточка «Веб-поиск» — настройка поискового провайдера воркспейса
 * (Serper / Tavily / DuckDuckGo) рядом с LLM-карточками на «Интеграциях». Сохранение —
 * PUT /api/ai/config { webSearch: { provider, apiKey?, num? } } (admin, ключ в секретах
 * воркспейса, в браузер только маска; пустой apiKey — оставить прежний). Без ключа работает
 * только duckduckgo (lite-фолбэк). Тумблер включения поиска — у сотрудника (вкладка «Знания»).
 */

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

const PROVIDER_LABELS: Record<"serper" | "tavily" | "duckduckgo", string> = {
  serper: "Serper (Google)",
  tavily: "Tavily",
  duckduckgo: "DuckDuckGo (без ключа)"
};

type Provider = "serper" | "tavily" | "duckduckgo";

export function WebSearchCard() {
  const status = useWebSearchStatus();
  const [provider, setProvider] = useState<Provider>("duckduckgo");
  const [apiKey, setApiKey] = useState("");
  const [num, setNum] = useState(5);
  const [apiKeyMask, setApiKeyMask] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const ws = status.data?.webSearch;
    if (ws) {
      setProvider(ws.provider);
      setNum(ws.num);
      setApiKeyMask(ws.apiKeyMask);
    }
  }, [status.data]);

  const save = async (): Promise<void> => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/ai/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ webSearch: { provider, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}), num } })
      });
      const body = (await res.json().catch(() => null)) as { webSearch?: { apiKeyMask: string | null }; message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Не удалось сохранить настройку веб-поиска");
      setApiKeyMask(body?.webSearch?.apiKeyMask ?? null);
      setApiKey("");
      setDirty(false);
      setFeedback("Конфигурация веб-поиска сохранена — включите тумблер «Искать в интернете» на вкладке «Знания» сотрудника.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
    } finally {
      setSaving(false);
    }
  };

  const providerButton = (id: Provider, label: string) => (
    <button
      type="button"
      aria-pressed={provider === id}
      data-testid={`websearch-provider-${id}`}
      onClick={() => { setProvider(id); setDirty(true); }}
      className={cn(
        "transition-ui inline-flex h-8 items-center rounded-chip border px-3 text-[13px] font-medium",
        provider === id ? "border-ring bg-accent-soft text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
      )}
    >
      {label}
    </button>
  );

  return (
    <Card data-testid="websearch-card">
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <h3 className="section-label">Веб-поиск</h3>
          {apiKeyMask ? <span className="text-xs text-muted-foreground" data-testid="websearch-key-mask">ключ: {apiKeyMask}</span> : null}
        </div>
        <p className="text-xs text-muted-foreground">
          Поисковый провайдер для сотрудников с включённым тумблером «Искать в интернете» (вкладка «Знания»):
          запрос перед поиском обезличивается (телефоны/email — масками), результаты передаются модели как
          внешний контент с требованием сослаться на URL источника.
        </p>
        {status.isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label="Поисковый провайдер">
              {providerButton("serper", PROVIDER_LABELS.serper)}
              {providerButton("tavily", PROVIDER_LABELS.tavily)}
              {providerButton("duckduckgo", PROVIDER_LABELS.duckduckgo)}
            </div>
            {provider !== "duckduckgo" ? (
              <label className="grid max-w-md gap-1 text-[13px] text-muted-foreground">
                API-ключ {apiKeyMask ? `(задан — ${apiKeyMask}; введите новый, чтобы заменить)` : "(обязателен)"}
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => { setApiKey(e.target.value); setDirty(true); }}
                  placeholder="Ключ поискового провайдера"
                  aria-label="API-ключ поискового провайдера"
                  data-testid="websearch-key"
                  className={FIELD}
                />
              </label>
            ) : null}
            <label className="grid max-w-[180px] gap-1 text-[13px] text-muted-foreground">
              Результатов в ответе (3–10)
              <input
                type="number"
                min={3}
                max={10}
                value={num}
                onChange={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 3 && n <= 10) { setNum(n); setDirty(true); } }}
                aria-label="Число результатов веб-поиска"
                data-testid="websearch-num"
                className={FIELD}
              />
            </label>
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={() => void save()} disabled={saving} data-testid="websearch-save">
                {saving ? "Сохраняю…" : "Сохранить"}
              </Button>
              {feedback ? <span className="text-xs text-muted-foreground" data-testid="websearch-feedback">{feedback}</span> : null}
              {error ? <span role="alert" className="text-xs text-critical" data-testid="websearch-error">{error}</span> : null}
            </div>
            {!dirty && feedback === null && !apiKeyMask ? (
              <p className="text-xs text-muted-foreground" data-testid="websearch-not-configured">
                Веб-поиск не настроен: включённый у сотрудника тумблер даст честную ошибку с подсказкой, пока провайдер не сохранён здесь.
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
