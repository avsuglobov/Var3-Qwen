"use client";

import { useEffect, useState } from "react";
import { Bot, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAiCheck, useAiStatus, useSaveAiConfig } from "@/lib/api/hooks";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Экран «ИИ-провайдер» в «Интеграциях» (R5, пункт 1.4; только admin): выбор провайдера
 * (z-ai SDK или OpenAI-совместимая точка), адрес API, модель, ключ с маской и «Заменить»
 * (полное значение в браузер не возвращается — вводится только новый), «Проверить связь» —
 * реальный минимальный вызов LLM на сервере. Конфигурация лежит в шифрованном secrets.json;
 * провайдер собирается на каждый вызов, поэтому изменения действуют сразу, без перезапуска
 * приложения. Подпись напоминает, где живёт ключ шифрования (R4B, пункт 1.5).
 */
export function AiProviderCard() {
  const statusQ = useAiStatus();
  const save = useSaveAiConfig();
  const check = useAiCheck();
  const [provider, setProvider] = useState<"zai" | "openai">("zai");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [keyOpen, setKeyOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  // Конфигурация с сервера — начальные значения полей (ключ не приходит, только маска).
  useEffect(() => {
    const s = statusQ.data;
    if (!s) return;
    if (s.provider === "zai" || s.provider === "openai") setProvider(s.provider);
    setBaseUrl(s.baseUrl ?? "");
    setModel(s.model ?? "");
  }, [statusQ.data]);

  if (statusQ.isLoading) {
    return (
      <Card data-testid="ai-provider-card">
        <CardContent className="space-y-2 pt-4">
          <Skeleton className="h-6 w-2/5" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-3/4" />
        </CardContent>
      </Card>
    );
  }

  const s = statusQ.data;
  const saveConfig = (): void => {
    setError("");
    setFeedback("");
    save.mutate(
      {
        provider,
        ...(provider === "openai" ? { baseUrl } : {}),
        ...(model ? { model } : {}),
        ...(keyOpen && keyInput ? { apiKey: keyInput } : {})
      },
      {
        onSuccess: (res) => {
          setKeyInput("");
          setKeyOpen(false);
          setFeedback(`Конфигурация сохранена — действует сразу, без перезапуска (ключ: ${res.apiKeyMask ?? "не задан"})`);
        },
        onError: (e) => setError(e.message)
      }
    );
  };

  const runCheck = (): void => {
    setError("");
    setFeedback("");
    check.mutate(undefined, {
      onSuccess: (res) => {
        if (res.ok) setFeedback(`${res.detail ?? "Связь OK"}${res.model ? ` · модель ${res.model}` : ""}`);
        else setError(res.message ?? "Проверка не удалась");
      },
      onError: (e) => setError(e.message)
    });
  };

  return (
    <Card data-testid="ai-provider-card">
      <CardContent className="space-y-3 pt-4">
        <div className="flex items-center gap-2">
          <Bot className="size-4 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium" data-testid="ai-provider-title">ИИ-провайдер</p>
        </div>
        <p className="text-xs text-muted-foreground">
          Провайдер отвечает за ответы AI-сотрудников и черновики. Без настроенного провайдера приложение честно
          помечает ответы как «демо-ответ». Ключ хранится только на сервере (шифрованный secrets.json) —
          в браузер уходит маска.
        </p>

        {feedback ? <p role="status" aria-live="polite" className="text-[12.5px]" data-testid="ai-provider-feedback">{feedback}</p> : null}
        {error ? <p role="alert" aria-live="polite" className="text-[12.5px] text-critical" data-testid="ai-provider-error">{error}</p> : null}

        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-muted-foreground">
            Провайдер
            <select
              className={FIELD}
              value={provider}
              onChange={(e) => setProvider(e.target.value === "openai" ? "openai" : "zai")}
              aria-label="Провайдер LLM"
              data-testid="ai-provider-select"
            >
              <option value="zai">z-ai SDK</option>
              <option value="openai">OpenAI-совместимый (адрес API)</option>
            </select>
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            Модель (пусто — дефолт провайдера)
            <input
              className={FIELD}
              placeholder="например, GLM-4.7 или gpt-4o-mini"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              aria-label="Модель LLM"
              data-testid="ai-model-input"
            />
          </label>
          {provider === "openai" ? (
            <label className="space-y-1 text-xs text-muted-foreground sm:col-span-2">
              Адрес API (baseUrl, например https://api.example.com/v1)
              <input
                className={FIELD}
                placeholder="https://api.example.com/v1"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                aria-label="Адрес API провайдера"
                data-testid="ai-base-input"
              />
            </label>
          ) : null}
          <div className="flex items-center gap-2 sm:col-span-2" data-testid="ai-key-row">
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" data-testid="ai-key-mask">
              Ключ: {s?.apiKeyMask ?? "не задан"}
            </span>
            <Button variant="secondary" size="sm" onClick={() => { setKeyOpen(!keyOpen); setKeyInput(""); }} data-testid="ai-key-replace">
              {keyOpen ? "Отменить замену" : "Заменить"}
            </Button>
          </div>
          {keyOpen ? (
            <label className="space-y-1 text-xs text-muted-foreground sm:col-span-2">
              Новый ключ (введите целиком — текущий будет заменён)
              <input
                className={FIELD}
                type="password"
                autoComplete="off"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                aria-label="Новый ключ провайдера"
                data-testid="ai-key-input"
              />
            </label>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={save.isPending} onClick={saveConfig} data-testid="ai-save">
            {save.isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Check className="size-3.5" aria-hidden />}
            Сохранить
          </Button>
          <Button variant="secondary" size="sm" disabled={check.isPending} onClick={runCheck} data-testid="ai-check">
            {check.isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            Проверить связь
          </Button>
        </div>

        <p className="text-[12.5px] text-muted-foreground" data-testid="ai-master-key-note" role="note">
          Ключ шифрования хранится в .data/master.key; на сервере задайте AIWS_MASTER_KEY.
        </p>
      </CardContent>
    </Card>
  );
}
