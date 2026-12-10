"use client";

import { useEffect, useState } from "react";

/**
 * Клиент формы оценки /rate/<token> (Волна 3, Шаг 9): пять звёзд (1–5), опциональный
 * комментарий, одна попытка (повторная оценка — честный отказ сервера). Состояние и
 * данные — публичный API /api/rate/<token> (GET — карточка диалога без содержимого
 * переписки, POST — оценка). Оценка из inline-кнопок Telegram приходит предзаполненной
 * (?score=5 / ?score=1) — её можно изменить до отправки.
 */

interface RateInfo {
  contactName: string;
  agentName: string | null;
  channel: string;
  score: number | null;
  comment: string | null;
}

const CHANNEL_LABELS: Record<string, string> = {
  widget: "чат на сайте",
  telegram: "Telegram",
  messenger: "мессенджер"
};

export function RateForm({ token }: { token: string }) {
  const [info, setInfo] = useState<RateInfo | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"loading" | "form" | "done" | "rated">("loading");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const preset = Number.parseInt(params.get("score") ?? "", 10);
    if (preset >= 1 && preset <= 5) setScore(preset);
    fetch(`/api/rate/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as (RateInfo & { message?: string }) | null;
        if (!res.ok) throw new Error(body?.message ?? "Ссылка не найдена");
        return body as RateInfo;
      })
      .then((data) => {
        setInfo(data);
        if (data.score !== null) setState("rated");
        else setState("form");
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : "Ссылка не найдена");
        setState("form");
      });
  }, [token]);

  const submit = async (): Promise<void> => {
    if (score === null || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/rate/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ score, ...(comment.trim() ? { comment: comment.trim() } : {}) })
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Оценку не удалось сохранить");
      setState("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Оценку не удалось сохранить");
    } finally {
      setSending(false);
    }
  };

  if (state === "loading") {
    return (
      <div className="w-full max-w-md rounded-card border border-border bg-card p-5 text-sm text-muted-foreground" role="status">
        Загружаем форму оценки…
      </div>
    );
  }

  if (state === "done") {
    return (
      <div className="w-full max-w-md rounded-card border border-border bg-card p-5 text-sm" data-testid="rate-done" role="status">
        Спасибо! Ваша оценка сохранена — мы используем её, чтобы сделать обслуживание лучше.
      </div>
    );
  }

  if (state === "rated") {
    return (
      <div className="w-full max-w-md rounded-card border border-border bg-card p-5 text-sm" data-testid="rate-already" role="status">
        Оценка по этой ссылке уже принята. Спасибо за обратную связь!
      </div>
    );
  }

  return (
    <div className="w-full max-w-md rounded-card border border-border bg-card p-5" data-testid="rate-form">
      <h1 className="text-base font-semibold text-foreground">Оцените качество обслуживания</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {info ? (
          <>
            Диалог с «{info.contactName}» ({CHANNEL_LABELS[info.channel] ?? "чат"}{info.agentName ? `, сотрудник «${info.agentName}»` : ""}) закрыт.
          </>
        ) : (
          error ?? ""
        )}
      </p>
      <div className="mt-4 flex items-center gap-2" role="radiogroup" aria-label="Оценка от 1 до 5">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            data-testid={`rate-star-${value}`}
            aria-checked={score === value}
            aria-label={`${value} ${value === 1 ? "звезда" : value < 5 ? "звезды" : "звёзд"}`}
            role="radio"
            onClick={() => setScore(value)}
            className={`rounded-chip px-3 py-2 text-lg transition-ui ${score !== null && value <= score ? "bg-primary-bg text-primary-bg-fg" : "border border-border bg-background text-muted-foreground"}`}
          >
            ★
          </button>
        ))}
      </div>
      <label className="mt-3 block text-xs text-muted-foreground" htmlFor="rate-comment">
        Комментарий (необязательно)
      </label>
      <textarea
        id="rate-comment"
        data-testid="rate-comment"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        rows={3}
        maxLength={500}
        placeholder="Что понравилось, а что стоит улучшить?"
        className="mt-1 w-full resize-none rounded-sm border border-input bg-background px-2.5 py-1.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      />
      {error ? (
        <p className="mt-2 text-[12px] text-critical" role="alert" data-testid="rate-error">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        data-testid="rate-submit"
        onClick={() => void submit()}
        disabled={score === null || sending}
        className="mt-3 w-full rounded-chip bg-primary-bg px-3 py-2 text-sm font-semibold text-primary-bg-fg transition-ui disabled:opacity-50"
      >
        {sending ? "Отправляем…" : "Отправить оценку"}
      </button>
    </div>
  );
}
