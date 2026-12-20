"use client";

import { useEffect, useState } from "react";
import { Mic } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Статус STT-шлюза воркспейса (часть ответа GET /api/ai/status; локальный тип — общий хук не расширяется). */
interface SttStatusView {
  stt: { provider: "whisper" | "yandex"; apiKeyMask: string; baseUrl: string | null; model: string | null; folderId: string | null } | null;
}

/** Читает блок STT из /api/ai/status (прямым fetch — как у WebSearchCard, свой подзапрос статуса). */
const useSttStatus = () =>
  useQuery({
    queryKey: ["ai-status-stt"],
    queryFn: async (): Promise<SttStatusView> => {
      const res = await fetch("/api/ai/status", { headers: { "content-type": "application/json" } });
      if (!res.ok) throw new Error("Не удалось получить статус STT");
      return (await res.json()) as SttStatusView;
    }
  });

/**
 * Волна 5 (Шаг 18): карточка «Распознавание голосовых (STT)» — настройка провайдера
 * распознавания рядом с LLM-карточками в «AI и модели» (Интеграции). Драйверы: whisper —
 * OpenAI-совместимый /v1/audio/transcriptions (кастомный baseUrl — Groq или локальный
 * whisper-сервер, модель whisper-1 / whisper-large-v3); yandex — Yandex SpeechKit REST
 * (нативный oggopus, нужен Folder ID облака). Сохранение — PUT /api/ai/config { stt: … }
 * (admin; ключ в зашифрованных секретах воркспейса AES-256-GCM, в браузер только маска;
 * пустой apiKey — оставить прежний). Лимиты распознавания: 120 секунд / 5 МБ; распознанный
 * текст перед передачей в LLM обезличивается (152-ФЗ).
 */

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

type Provider = "whisper" | "yandex";

const PROVIDER_LABELS: Record<Provider, string> = {
  whisper: "Whisper (OpenAI-совместимый)",
  yandex: "Yandex SpeechKit"
};

export function SttCard() {
  const status = useSttStatus();
  const [provider, setProvider] = useState<Provider>("whisper");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [folderId, setFolderId] = useState("");
  const [apiKeyMask, setApiKeyMask] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const stt = status.data?.stt;
    if (stt) {
      setProvider(stt.provider);
      setApiKeyMask(stt.apiKeyMask);
      setBaseUrl(stt.baseUrl ?? "");
      setModel(stt.model ?? "");
      setFolderId(stt.folderId ?? "");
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
        body: JSON.stringify({
          stt: {
            provider,
            ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
            ...(baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
            ...(model.trim() ? { model: model.trim() } : {}),
            ...(provider === "yandex" && folderId.trim() ? { folderId: folderId.trim() } : {})
          }
        })
      });
      const body = (await res.json().catch(() => null)) as { stt?: { apiKeyMask: string }; message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Не удалось сохранить настройку STT");
      setApiKeyMask(body?.stt?.apiKeyMask ?? null);
      setApiKey("");
      setDirty(false);
      setFeedback("Конфигурация STT сохранена — голосовые сообщения в каналах будут распознаваться (лимит 120 с / 5 МБ).");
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
      data-testid={`stt-provider-${id}`}
      onClick={() => {
        setProvider(id);
        setDirty(true);
      }}
      className={cn(
        "transition-ui inline-flex h-8 items-center rounded-chip border px-3 text-[13px] font-medium",
        provider === id ? "border-ring bg-accent-soft text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
      )}
    >
      {label}
    </button>
  );

  return (
    <Card data-testid="stt-card">
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Mic className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <h3 className="section-label min-w-0 break-words">Распознавание голосовых (STT)</h3>
          {apiKeyMask ? <span className="text-xs text-muted-foreground" data-testid="stt-key-mask">ключ: {apiKeyMask}</span> : null}
        </div>
        <p className="text-xs text-muted-foreground">
          Провайдер распознавания голосовых сообщений в Telegram и мессенджерах: аудио до 120 секунд и 5 МБ распознаётся
          и попадает в диалог как «🎤 [Голосовое]: …». Перед передачей в LLM текст обезличивается (телефоны/email —
          масками, 152-ФЗ). Whisper совместим с OpenAI /v1/audio/transcriptions — адрес можно указать на Groq или
          локальный whisper-сервер; Yandex SpeechKit работает нативно с oggopus и требует Folder ID облака.
        </p>
        {status.isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label="STT-провайдер">
              {providerButton("whisper", PROVIDER_LABELS.whisper)}
              {providerButton("yandex", PROVIDER_LABELS.yandex)}
            </div>
            <label className="grid max-w-md gap-1 text-[13px] text-muted-foreground">
              API-ключ {apiKeyMask ? `(задан — ${apiKeyMask}; введите новый, чтобы заменить)` : "(обязателен)"}
              <input
                type="password"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setDirty(true);
                }}
                placeholder={provider === "yandex" ? "Api-Key Yandex Cloud" : "Ключ OpenAI / Groq / локального сервера"}
                aria-label="API-ключ STT-провайдера"
                data-testid="stt-key"
                className={FIELD}
              />
            </label>
            {provider === "whisper" ? (
              <>
                <label className="grid max-w-md gap-1 text-[13px] text-muted-foreground">
                  Base URL (необязательно; по умолчанию api.openai.com)
                  <input
                    type="text"
                    value={baseUrl}
                    onChange={(e) => {
                      setBaseUrl(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="https://api.groq.com или адрес локального whisper-сервера"
                    aria-label="Base URL STT-провайдера"
                    data-testid="stt-base-url"
                    className={FIELD}
                  />
                </label>
                <label className="grid max-w-md gap-1 text-[13px] text-muted-foreground">
                  Модель (необязательно; по умолчанию whisper-1)
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => {
                      setModel(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="whisper-1 / whisper-large-v3"
                    aria-label="Модель STT"
                    data-testid="stt-model"
                    className={FIELD}
                  />
                </label>
              </>
            ) : (
              <label className="grid max-w-md gap-1 text-[13px] text-muted-foreground">
                Folder ID облака Яндекс (обязателен)
                <input
                  type="text"
                  value={folderId}
                  onChange={(e) => {
                    setFolderId(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Идентификатор каталога Yandex Cloud"
                  aria-label="Folder ID Yandex Cloud"
                  data-testid="stt-folder-id"
                  className={FIELD}
                />
              </label>
            )}
            <div>
              <Button size="sm" onClick={() => void save()} disabled={saving || (provider === "yandex" && !folderId.trim() && !apiKeyMask) || (!dirty && !apiKey.trim())} data-testid="stt-save">
                {saving ? "Сохраняю…" : "Сохранить STT"}
              </Button>
            </div>
            {feedback ? (
              <p role="status" className="text-xs text-muted-foreground" data-testid="stt-feedback" aria-live="polite">
                {feedback}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="text-xs text-destructive" data-testid="stt-error">
                {error}
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
