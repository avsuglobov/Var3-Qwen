"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Клиент публичной страницы онлайн-записи (Волна 2, Шаг 7): даты на 14 дней, сетка слотов
 * выбранного дня (занятые окна «Календаря» воркспейса уже вычтены сервером), форма имени и
 * контакта. Ошибки честные: занятый слот (гонка) — «выберите другое время», лимит запросов —
 * Retry-After. Успех: событие в календаре компании и лид в её CRM.
 */

interface SlotsResponse {
  workspace: string | null;
  days: number;
  dates: Array<{ date: string; slots: string[] }>;
}

interface BookingSuccess {
  date: string;
  time: string;
}

const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

function dateLabel(date: string): { day: string; month: string; weekday: string } {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(y!, (m ?? 1) - 1, d!);
  return { day: String(d), month: MONTHS[(m ?? 1) - 1] ?? "", weekday: WEEKDAYS[dt.getDay()] ?? "" };
}

export function BookingView({ slug, workspaceName }: { slug: string; workspaceName: string }) {
  const [data, setData] = useState<SlotsResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<BookingSuccess | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/book/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Не удалось загрузить свободные окна");
        return (await res.json()) as SlotsResponse;
      })
      .then((d) => {
        setData(d);
        const first = d.dates.find((x) => x.slots.length > 0);
        setSelectedDate(first?.date ?? d.dates[0]?.date ?? null);
      })
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : "Неизвестная ошибка"));
  }, [slug]);

  const slots = useMemo(() => data?.dates.find((d) => d.date === selectedDate)?.slots ?? [], [data, selectedDate]);

  const submit = async (): Promise<void> => {
    if (!selectedDate || !selectedSlot || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/book/${encodeURIComponent(slug)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ date: selectedDate, time: selectedSlot, name: name.trim(), contact: contact.trim() })
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; date?: string; time?: string; message?: string } | null;
      if (!res.ok) throw new Error(body?.message ?? "Не удалось создать запись — попробуйте ещё раз");
      setSuccess({ date: body?.date ?? selectedDate, time: body?.time ?? selectedSlot });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
      // Слот мог занять кто-то другой — обновим сетку честно.
      const fresh = await fetch(`/api/book/${encodeURIComponent(slug)}`, { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<SlotsResponse>) : null)).catch(() => null);
      if (fresh) setData(fresh);
    } finally {
      setBusy(false);
    }
  };

  if (success) {
    const label = dateLabel(success.date);
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center bg-background p-5" data-testid="book-success">
        <div className="rounded-card border border-border bg-card p-5">
          <h1 className="text-lg font-semibold text-foreground">Вы записаны!</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Встреча с {workspaceName}: {label.weekday}, {label.day} {label.month}, {success.time} (час). Мы создали событие в календаре компании — при переносе времени с вами свяжутся по указанному контакту.
          </p>
        </div>
      </main>
    );
  }

  const selectedLabel = selectedDate ? dateLabel(selectedDate) : null;

  return (
    <main className="mx-auto min-h-dvh max-w-2xl bg-background px-4 py-6" data-testid="booking-page">
      <header className="flex items-center gap-2">
        <CalendarDays className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-foreground">Онлайн-запись — {workspaceName}</h1>
          <p className="text-xs text-muted-foreground">Выберите дату и свободное время (встреча — один час). Запись бесплатна и подтверждается компанией.</p>
        </div>
      </header>

      {loadError ? (
        <p className="mt-4 text-sm text-critical" role="alert" data-testid="book-load-error">
          {loadError}
        </p>
      ) : !data ? (
        <p className="mt-6 text-sm text-muted-foreground" data-testid="book-loading">
          Загружаем свободные окна…
        </p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Дата встречи" data-testid="book-dates">
            {data.dates.map((d) => {
              const label = dateLabel(d.date);
              return (
                <button
                  key={d.date}
                  type="button"
                  aria-pressed={selectedDate === d.date}
                  data-testid={`book-date-${d.date}`}
                  onClick={() => {
                    setSelectedDate(d.date);
                    setSelectedSlot(null);
                  }}
                  className={cn(
                    "transition-ui inline-flex min-w-[74px] flex-col items-center rounded-chip border px-2.5 py-1.5 text-[13px]",
                    selectedDate === d.date ? "border-ring bg-accent-soft text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground",
                    d.slots.length === 0 && "opacity-60"
                  )}
                >
                  <span className="font-medium">
                    {label.day} {label.month}
                  </span>
                  <span className="text-[11px]">{d.slots.length > 0 ? `${d.slots.length} окон` : "нет окон"}</span>
                </button>
              );
            })}
          </div>

          {selectedLabel ? (
            <p className="mt-4 text-sm font-medium text-foreground" data-testid="book-selected-date">
              {selectedLabel.weekday}, {selectedLabel.day} {selectedLabel.month}:
            </p>
          ) : null}
          <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-6" data-testid="book-slots">
            {slots.length === 0 ? (
              <p className="col-span-full text-sm text-muted-foreground">На этот день свободных окон нет — выберите другую дату.</p>
            ) : (
              slots.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={selectedSlot === t}
                  data-testid={`book-slot-${t}`}
                  onClick={() => setSelectedSlot(t)}
                  className={cn(
                    "transition-ui h-9 rounded-chip border px-2 text-[13px] font-data font-medium",
                    selectedSlot === t ? "border-ring bg-accent-soft text-foreground" : "border-border bg-card text-foreground hover:border-ring"
                  )}
                >
                  {t}
                </button>
              ))
            )}
          </div>

          <form
            className="mt-5 space-y-2 rounded-card border border-border bg-card p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <p className="text-[13px] font-medium text-foreground">Ваши данные</p>
            <label className="block text-xs text-muted-foreground">
              Имя
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={300} required data-testid="book-name" className="mt-1 h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring" />
            </label>
            <label className="block text-xs text-muted-foreground">
              Телефон или e-mail для связи
              <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={300} required data-testid="book-contact" className="mt-1 h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring" />
            </label>
            <Button size="sm" type="submit" disabled={!selectedSlot || busy || !name.trim() || !contact.trim()} data-testid="book-submit">
              {busy ? "Создаём запись…" : "Записаться"}
            </Button>
            {!selectedSlot ? <p className="text-xs text-muted-foreground">Сначала выберите свободное время.</p> : null}
          </form>
        </>
      )}

      {error ? (
        <p className="mt-3 text-sm text-critical" role="alert" data-testid="book-error">
          {error}
        </p>
      ) : null}
    </main>
  );
}
