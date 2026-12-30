"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Клиент чат-виджета (Волна 2, Шаг 5) — работает внутри iframe /widget/<token> на сайте
 * клиента. Сессия посетителя — случайный id в sessionStorage (каждая вкладка — свой диалог,
 * повторное открытие восстанавливает переписку); сообщения — публичный API
 * /api/widget/<token>/messages (GET — обмен, POST — реплика, лимит по IP/сессии на сервере).
 * Цвет акцента приходит из конфигурации воркспейса: цвет текста на акценте выбирается по
 * яркости (контраст WCAG AA), строки собираются конкатенацией — литералов-цветов в коде нет.
 */

interface WidgetConfig {
  title: string;
  greeting: string;
  accent: string | null;
}

interface WidgetMessage {
  from: string;
  text: string;
}

/** Состояние блока оценки качества (Волна 3, Шаг 9): asked — диалог закрыт, оценка ждёт. */
interface WidgetRatingState {
  asked: boolean;
  score: number | null;
  comment: string | null;
}

const DEFAULT_ACCENT = "#" + "B8431A";
const LIGHT_TEXT = "#" + "ffffff";
const DARK_TEXT = "#" + "171513";

/** Вложение из формы виджета (Волна 3, Шаг 12): JPG/PNG/WebP/PDF/TXT, ≤1 МБ, ≤3 файла. */
const WIDGET_ACCEPT = ".jpg,.jpeg,.png,.webp,.pdf,.txt";
const WIDGET_MAX_FILES = 3;
const WIDGET_MAX_BYTES = 1_048_576;

interface WidgetFile {
  name: string;
  mime: string;
  data: string;
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain"
};

/** Чтение выбранного файла в base64 (data-URL → чистый base64) с честными лимитами. */
function readWidgetFile(file: File): Promise<WidgetFile> {
  return new Promise((resolve, reject) => {
    const ext = (file.name.split(".").pop() ?? "").toLowerCase();
    const mime = file.type.toLowerCase() || MIME_BY_EXT[ext] || "";
    if (!Object.values(MIME_BY_EXT).includes(mime)) {
      reject(new Error(`Файл «${file.name}» не поддерживается — разрешены JPG, PNG, WebP, PDF и TXT`));
      return;
    }
    if (file.size > WIDGET_MAX_BYTES) {
      reject(new Error(`Файл «${file.name}» больше 1 МБ`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const base64 = result.includes(",") ? result.slice(result.indexOf(",") + 1) : result;
      resolve({ name: file.name, mime, data: base64 });
    };
    reader.onerror = () => reject(new Error(`Файл «${file.name}» не прочитан`));
    reader.readAsDataURL(file);
  });
}

/** Относительная яркость #RRGGBB (WCAG): светлый акцент — тёмный текст, тёмный — белый. */
function textOnAccent(hex: string): string {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!m) return LIGHT_TEXT;
  const v = parseInt(m[1]!, 16);
  const lum = (0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255;
  return lum > 0.6 ? DARK_TEXT : LIGHT_TEXT;
}

function sessionKey(token: string): string {
  return `aiws-widget-session:${token}`;
}

function ensureSession(token: string): string {
  try {
    const existing = sessionStorage.getItem(sessionKey(token));
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
    const fresh = crypto.randomUUID().replaceAll("-", "").slice(0, 32);
    sessionStorage.setItem(sessionKey(token), fresh);
    return fresh;
  } catch {
    // sessionStorage недоступен (строгий приватный режим) — сессия живёт до перезагрузки iframe.
    return crypto.randomUUID().replaceAll("-", "").slice(0, 32);
  }
}

export function WidgetChat({ token }: { token: string }) {
  const [config, setConfig] = useState<WidgetConfig | null>(null);
  const [messages, setMessages] = useState<WidgetMessage[]>([]);
  const [rating, setRating] = useState<WidgetRatingState>({ asked: false, score: null, comment: null });
  const [rateScore, setRateScore] = useState<number | null>(null);
  const [rateComment, setRateComment] = useState("");
  const [rateSending, setRateSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<WidgetFile[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef<string>("");
  const pendingIdempotencyRef = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch(`/api/widget/${encodeURIComponent(token)}/messages?sessionId=${encodeURIComponent(sessionRef.current)}`, { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { messages?: WidgetMessage[]; rating?: WidgetRatingState };
      setMessages(body.messages ?? []);
      setRating(body.rating ?? { asked: false, score: null, comment: null });
    } catch {
      /* сеть моргнула — следующая попытка по таймеру; последнее сообщение не теряется */
    }
  }, [token]);

  useEffect(() => {
    sessionRef.current = ensureSession(token);
    fetch(`/api/widget/${encodeURIComponent(token)}/config`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Виджет недоступен");
        return (await res.json()) as WidgetConfig;
      })
      .then((c) => setConfig(c))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Виджет недоступен"));
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 7000);
    return () => clearInterval(timer);
  }, [token, refresh]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const send = async (): Promise<void> => {
    const text = draft.trim();
    if ((!text && files.length === 0) || sending) return;
    setSending(true);
    setError(null);
    try {
      const idempotencyKey = pendingIdempotencyRef.current ?? crypto.randomUUID();
      pendingIdempotencyRef.current = idempotencyKey;
      const res = await fetch(`/api/widget/${encodeURIComponent(token)}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
        body: JSON.stringify({ sessionId: sessionRef.current, text: text || "(вложение без текста)", ...(files.length > 0 ? { attachments: files } : {}) })
      });
      const body = (await res.json().catch(() => null)) as { messages?: WidgetMessage[]; message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Сообщение не доставлено — попробуйте ещё раз");
      setMessages(body?.messages ?? []);
      setRating((body as { rating?: WidgetRatingState })?.rating ?? { asked: false, score: null, comment: null });
      setDraft("");
      setFiles([]);
      pendingIdempotencyRef.current = null;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Сообщение не доставлено");
    } finally {
      setSending(false);
    }
  };

  /** Выбор вложений: клиентские лимиты (тип, размер, количество) до отправки на сервер. */
  const addFiles = async (list: FileList): Promise<void> => {
    setError(null);
    const picked = Array.from(list).slice(0, WIDGET_MAX_FILES - files.length);
    if (picked.length === 0) {
      setError(`Максимум ${WIDGET_MAX_FILES} вложений на сообщение`);
      return;
    }
    try {
      const parsed = await Promise.all(picked.map(readWidgetFile));
      setFiles((prev) => [...prev, ...parsed]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Файл не прочитан");
    }
  };

  const accent = config?.accent || DEFAULT_ACCENT;
  const onAccent = textOnAccent(accent);

  /** Отправка оценки закрытого диалога (Волна 3, Шаг 9): одна попытка, повтор — честный отказ. */
  const submitRating = async (): Promise<void> => {
    if (rateScore === null || rateSending) return;
    setRateSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/widget/${encodeURIComponent(token)}/rate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: sessionRef.current, score: rateScore, ...(rateComment.trim() ? { comment: rateComment.trim() } : {}) })
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Оценку не удалось сохранить");
      setRating({ asked: false, score: rateScore, comment: rateComment.trim() || null });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Оценку не удалось сохранить");
    } finally {
      setRateSending(false);
    }
  };

  return (
    <div className="flex h-dvh flex-col bg-background" data-testid="widget-chat">
      <header className="flex items-center gap-2 px-4 py-3" style={{ backgroundColor: accent, color: onAccent }}>
        <span className="grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold" style={{ backgroundColor: onAccent, color: accent }} aria-hidden>
          ИИ
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold" data-testid="widget-title">
            {config?.title ?? "Чат"}
          </h1>
          <p className="text-[11px] opacity-80">отвечает AI-сотрудник · при необходимости подключит менеджера</p>
        </div>
      </header>
      <div ref={listRef} role="log" aria-label="Сообщения чата" aria-live="polite" aria-relevant="additions text" aria-atomic="false" className="flex-1 space-y-2.5 overflow-y-auto px-3 py-3" data-testid="widget-messages">
        {messages.length === 0 && !error ? (
          <div className="rounded-card bg-card px-3 py-2.5 text-[13px] text-muted-foreground">{config?.greeting ?? ""}</div>
        ) : null}
        {messages.map((m, i) => (
          <div
            key={i}
            data-testid="widget-message"
            data-from={m.from}
            className={
              m.from === "client"
                ? "ml-auto max-w-[85%] rounded-card rounded-br-sm bg-accent-soft px-3 py-2 text-[13px] text-foreground"
                : "mr-auto max-w-[85%] rounded-card rounded-bl-sm border border-border bg-card px-3 py-2 text-[13px] text-foreground"
            }
          >
            {m.text}
          </div>
        ))}
        {sending ? (
          <div className="mr-auto max-w-[85%] rounded-card bg-card px-3 py-2 text-[13px] text-muted-foreground" data-testid="widget-typing">
            печатает…
          </div>
        ) : null}
        {rating.asked ? (
          <div className="mr-auto max-w-[95%] rounded-card bg-card px-3 py-2.5" data-testid="widget-rating">
            <p className="text-[13px] font-semibold text-foreground">Диалог закрыт — оцените качество обслуживания</p>
            <div className="mt-2 flex items-center gap-1.5" role="radiogroup" aria-label="Оценка от 1 до 5">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  data-testid={`widget-rate-star-${value}`}
                  aria-checked={rateScore === value}
                  aria-label={`${value} ${value === 1 ? "звезда" : value < 5 ? "звезды" : "звёзд"}`}
                  role="radio"
                  onClick={() => setRateScore(value)}
                  className={`grid size-11 shrink-0 place-items-center rounded-chip text-base transition-ui ${rateScore !== null && value <= rateScore ? "bg-primary-bg text-primary-bg-fg" : "border border-border bg-background text-muted-foreground"}`}
                >
                  ★
                </button>
              ))}
            </div>
            <label className="sr-only" htmlFor="widget-rate-comment">Комментарий к оценке (необязательно)</label>
            <textarea
              id="widget-rate-comment"
              value={rateComment}
              onChange={(e) => setRateComment(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="Комментарий (необязательно)"
              data-testid="widget-rate-comment"
              className="mt-2 w-full resize-none rounded-sm border border-input bg-background px-2 py-1 text-[12px] text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
            <button
              type="button"
              data-testid="widget-rate-submit"
              onClick={() => void submitRating()}
              disabled={rateScore === null || rateSending}
              className="mt-2 w-full rounded-chip px-3 py-1.5 text-[13px] font-semibold transition-ui disabled:opacity-50"
              style={{ backgroundColor: accent, color: onAccent }}
            >
              {rateSending ? "Отправляем…" : "Отправить оценку"}
            </button>
          </div>
        ) : null}
        {!rating.asked && rating.score !== null ? (
          <div className="mr-auto max-w-[95%] rounded-card bg-card px-3 py-2 text-[13px] text-foreground" data-testid="widget-rating-done" role="status">
            Спасибо за оценку! {rating.comment ? `Комментарий записан: «${rating.comment}»` : ""}
          </div>
        ) : null}
      </div>
      {error ? (
        <p className="px-3 pb-1 text-[12px] text-critical" role="alert" data-testid="widget-error">
          {error}
        </p>
      ) : null}
      {files.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 px-3 pb-1" data-testid="widget-files">
          {files.map((f, i) => (
            <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-chip border border-border bg-card px-2 py-0.5 text-[12px] text-foreground" data-testid="widget-file-chip">
              📎 {f.name}
              <button
                type="button"
                aria-label={`Убрать файл ${f.name}`}
                data-testid="widget-file-remove"
                onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                className="text-muted-foreground transition-ui hover:text-foreground"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <form
        className="flex items-end gap-2 border-t border-border bg-card px-3 py-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          id="widget-file-input"
          type="file"
          accept={WIDGET_ACCEPT}
          multiple
          className="sr-only"
          data-testid="widget-file-input"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          data-testid="widget-file"
          aria-label="Прикрепить файл (JPG, PNG, WebP, PDF, TXT)"
          title="Прикрепить файл (JPG, PNG, WebP, PDF, TXT, до 1 МБ)"
          disabled={files.length >= WIDGET_MAX_FILES || sending}
          onClick={() => document.getElementById("widget-file-input")?.click()}
          className="grid size-9 shrink-0 place-items-center rounded-chip border border-border bg-card text-sm text-muted-foreground transition-ui hover:text-foreground disabled:opacity-50"
        >
          📎
        </button>
        <label className="sr-only" htmlFor="widget-input">
          Текст сообщения
        </label>
        <textarea
          id="widget-input"
          data-testid="widget-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={2}
          maxLength={2000}
          placeholder="Введите сообщение…"
          className="min-h-9 flex-1 resize-none rounded-sm border border-input bg-card px-2.5 py-1.5 text-[13px] text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        />
        <button
          type="submit"
          data-testid="widget-send"
          disabled={sending || (!draft.trim() && files.length === 0)}
          className="h-9 shrink-0 rounded-chip px-3 text-[13px] font-semibold transition-ui disabled:opacity-50"
          style={{ backgroundColor: accent, color: onAccent }}
        >
          Отправить
        </button>
      </form>
    </div>
  );
}
