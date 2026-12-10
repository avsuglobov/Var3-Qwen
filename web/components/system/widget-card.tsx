"use client";

import { useEffect, useState } from "react";
import { MessagesSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Волна 2 (Шаг 5): карточка «Веб-виджет» на «Интеграциях» — публичный встраиваемый чат сайта.
 * Первый запуск генерирует токен /widget/<token> (реестр публичных маршрутов), далее
 * настраиваются заголовок, приветствие, цвет акцента, позиция окна и разрешённые домены
 * (проверка Origin публичного API). Готовый HTML-сниппет собирается под текущий хост —
 * копируется на сайт владельцем. Хранение — блок widget в секретах воркспейса (PUT /api/widget/config).
 */

interface WidgetConfigView {
  token: string | null;
  enabled?: boolean;
  title?: string;
  greeting?: string;
  accent?: string | null;
  position?: string;
  domains?: string[];
}

const DEFAULT_ACCENT = "#" + "B8431A";

export function WidgetCard() {
  const [config, setConfig] = useState<WidgetConfigView | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [title, setTitle] = useState("Чат поддержки");
  const [greeting, setGreeting] = useState("Здравствуйте! Задайте вопрос — ответим и при необходимости передадим менеджеру.");
  const [accent, setAccent] = useState(DEFAULT_ACCENT);
  const [position, setPosition] = useState<"bottom-right" | "bottom-left">("bottom-right");
  const [domains, setDomains] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/widget/config", { headers: { "content-type": "application/json" } })
      .then(async (res) => {
        if (!res.ok) throw new Error("Не удалось получить конфигурацию виджета");
        return (await res.json()) as WidgetConfigView;
      })
      .then((c) => {
        setConfig(c);
        setEnabled(c.enabled !== false);
        if (c.title) setTitle(c.title);
        if (c.greeting) setGreeting(c.greeting);
        if (c.accent) setAccent(c.accent);
        if (c.position === "bottom-left") setPosition("bottom-left");
        if (c.domains?.length) setDomains(c.domains.join("\n"));
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Неизвестная ошибка"));
  }, []);

  const save = async (generateToken = false): Promise<void> => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/widget/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(generateToken ? { generateToken: true } : {}),
          enabled,
          title: title.trim() || "Чат поддержки",
          greeting: greeting.trim() || "Здравствуйте!",
          accent: /^#[0-9a-fA-F]{6}$/.test(accent.trim()) ? accent.trim().toUpperCase() : undefined,
          position,
          domains: domains.split(/[\n,]+/).map((d) => d.trim()).filter(Boolean)
        })
      });
      const body = (await res.json().catch(() => null)) as WidgetConfigView & { message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Не удалось сохранить конфигурацию виджета");
      setConfig(body);
      setFeedback(generateToken ? "Виджет создан — вставьте сниппет на сайт и настройте приветствие." : "Конфигурация виджета сохранена.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
    } finally {
      setSaving(false);
    }
  };

  const snippet = config?.token
    ? `<script src="${typeof window !== "undefined" ? window.location.origin : ""}/widget.js" data-token="${config.token}" data-accent="${accent}" data-position="${position}" defer></script>`
    : null;

  const copy = async (): Promise<void> => {
    if (!snippet) return;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Не удалось скопировать — выделите сниппет вручную");
    }
  };

  const positionButton = (id: "bottom-right" | "bottom-left", label: string) => (
    <button
      type="button"
      aria-pressed={position === id}
      data-testid={`widget-position-${id}`}
      onClick={() => setPosition(id)}
      className={cn(
        "transition-ui inline-flex h-8 items-center rounded-chip border px-3 text-[13px] font-medium",
        position === id ? "border-ring bg-accent-soft text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
      )}
    >
      {label}
    </button>
  );

  return (
    <Card data-testid="widget-card">
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <MessagesSquare className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <h3 className="section-label">Веб-виджет чата</h3>
          {config?.token ? (
            <span className="text-xs text-muted-foreground" data-testid="widget-token">
              токен: {config.token.slice(0, 10)}…
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">не создан</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Публичный чат для сайта: посетители пишут в окно на вашей странице, диалоги и автолиды появляются в «Диалогах» и CRM,
          отвечает AI-сотрудник по правилам маршрутизации (канал «widget»). Лимит частоты и проверка доменов — на сервере.
        </p>
        {!config ? (
          <Skeleton className="h-10 w-full" />
        ) : !config.token ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => void save(true)} disabled={saving} data-testid="widget-create">
              Создать виджет
            </Button>
            <span className="text-xs text-muted-foreground">токен генерируется один раз и не меняется — ссылки на сайте не сломаются</span>
          </div>
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label="Позиция окна на экране">
              {positionButton("bottom-right", "Справа внизу")}
              {positionButton("bottom-left", "Слева внизу")}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-xs text-muted-foreground">
                Заголовок окна
                <input data-testid="widget-title-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={FIELD} />
              </label>
              <label className="block text-xs text-muted-foreground">
                Цвет акцента (#RRGGBB)
                <span className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Выбор цвета акцента"
                    value={/^#[0-9a-fA-F]{6}$/.test(accent) ? accent : DEFAULT_ACCENT}
                    onChange={(e) => setAccent(e.target.value.toUpperCase())}
                    className="h-9 w-10 shrink-0 rounded-sm border border-input bg-card"
                  />
                  <input data-testid="widget-accent" value={accent} onChange={(e) => setAccent(e.target.value)} maxLength={7} className={FIELD} />
                </span>
              </label>
            </div>
            <label className="block text-xs text-muted-foreground">
              Приветственное сообщение
              <textarea data-testid="widget-greeting" value={greeting} onChange={(e) => setGreeting(e.target.value)} maxLength={500} rows={2} className={cn(FIELD, "resize-y")} />
            </label>
            <label className="block text-xs text-muted-foreground">
              Разрешённые домены (по одному в строке; «*.example.com» — все поддомены; пусто — только этот хост)
              <textarea
                data-testid="widget-domains"
                value={domains}
                onChange={(e) => setDomains(e.target.value)}
                rows={2}
                placeholder={"example.com\n*.example.com"}
                className={cn(FIELD, "resize-y font-data")}
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-[13px] text-foreground">
                <input type="checkbox" data-testid="widget-enabled" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-[var(--primary)]" />
                Виджет включён
              </label>
              <Button size="sm" onClick={() => void save(false)} disabled={saving} data-testid="widget-save">
                Сохранить
              </Button>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-foreground">Сниппет для вставки на сайт (перед &lt;/body&gt;):</p>
              <pre data-testid="widget-snippet" className="overflow-x-auto rounded-card border border-border bg-elevated px-3 py-2 font-data text-[11px] leading-relaxed text-foreground">
                {snippet}
              </pre>
              <Button size="sm" variant="secondary" onClick={() => void copy()} data-testid="widget-copy">
                {copied ? "Скопировано" : "Копировать сниппет"}
              </Button>
            </div>
          </>
        )}
        {feedback ? (
          <p className="text-xs text-status" role="status" data-testid="widget-feedback">
            {feedback}
          </p>
        ) : null}
        {error ? (
          <p className="text-xs text-critical" role="alert" data-testid="widget-error">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring";
