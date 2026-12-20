"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { useAuthStatus, useLeads, useTgAi, useTgMessages, useTgPoll, useTgReply, useUpdateTgMessage, type TgAiAction } from "@/lib/api/hooks";
import { TG_STATUSES, type TgMessage } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/**
 * Вкладка «Telegram» раздела «Диалоги» (этап 22): входящие сообщения ботов — список,
 * карточка с текстом и медиа, статусы «Новое / В работе / Обработано», привязка к лиду
 * (перепривязка и отвязка вручную — решение этапа 22), AI-функции (саммари, классификация,
 * черновик ответа — каждую может выключить админ фиче-флагом) и отправка ответа через бота
 * (лимиты 60/час на бота, 1 сообщение / 3 с на чат — честная ошибка при превышении).
 * Источники AI-ответов помечены честно: «демо…, не LLM» или модель провайдера.
 */

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

const STATUS_STYLE: Record<string, string> = {
  "Новое": "bg-muted text-foreground",
  "В работе": "bg-muted",
  "Обработано": "bg-muted text-muted-foreground"
};

function timeLabel(ms: number): string {
  return new Date(ms).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function TelegramView() {
  const messages = useTgMessages();
  const leads = useLeads();
  const auth = useAuthStatus();
  const readOnly = auth.data?.user?.role === "viewer";
  const updateMessage = useUpdateTgMessage();
  const tgAi = useTgAi();
  const tgReply = useTgReply();
  const tgPoll = useTgPoll();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [tone, setTone] = useState("деловой");
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const list: TgMessage[] = (messages.data ?? []).slice().sort((a, b) => b.date - a.date);
  const selected = list.find((m) => m.id === selectedId) ?? null;

  const loading = messages.isPending || leads.isPending;

  if (loading) {
    return (
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]" aria-busy="true" aria-label="Загрузка сообщений Telegram">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (messages.isError) {
    return <ErrorState message={messages.error.message} onRetry={() => void messages.refetch()} />;
  }
  if (leads.isError) {
    return <ErrorState message={`Не удалось загрузить лиды: ${leads.error.message}`} onRetry={() => void leads.refetch()} />;
  }

  const runAi = (action: TgAiAction) => {
    if (!selected) return;
    setAiNote(null);
    tgAi.mutate(
      { id: selected.id, action, ...(action === "draft" ? { tone } : {}) },
      {
        onSuccess: (res) => {
          if (action === "draft") setReply(res.text);
          setAiNote(res.note);
        },
        onError: (e) => setAiNote(e.message)
      }
    );
  };

  const sendReply = () => {
    if (!selected || !reply.trim()) return;
    tgReply.mutate(
      { id: selected.id, text: reply.trim() },
      {
        onSuccess: (res) => {
          setReply("");
          setFeedback(`Ответ отправлен в чат ${res.to}`);
        },
        onError: (e) => setFeedback(e.message)
      }
    );
  };

  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className="min-w-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm text-muted-foreground">Сообщений: {list.length}</h2>
          {!readOnly ? <Button
            variant="secondary"
            data-testid="tg-poll-now"
            disabled={tgPoll.isPending}
            onClick={() =>
              tgPoll.mutate(undefined, {
                onSuccess: (res) => {
                  const err = Object.values(res.errors)[0];
                  setFeedback(err ? `Проверка Telegram: ${err}` : `Проверка Telegram завершена — новых сообщений ${res.fetched}, лидов создано ${res.leadsCreated}`);
                },
                onError: (e) => setFeedback(e.message)
              })
            }
          >
            {tgPoll.isPending ? "Проверяю…" : "Проверить Telegram сейчас"}
          </Button> : null}
        </div>
        {list.length === 0 ? (
          <Card data-testid="tg-empty">
            <EmptyState title="Сообщений нет" hint="Настройте бота в Настройках → Telegram — входящие сообщения появятся здесь." />
          </Card>
        ) : (
          <ul className="space-y-2" data-testid="tg-list">
            {list.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  data-testid="tg-item"
                  onClick={() => {
                    setSelectedId(m.id);
                    setReply("");
                    setAiNote(null);
                    setFeedback(null);
                  }}
                  className={cn(
                    "w-full rounded-sm border border-border bg-card p-3 text-left transition-colors hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-ring",
                    selected?.id === m.id && "border-accent"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm">{m.from}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-xs", STATUS_STYLE[m.status] ?? "bg-muted")}>{m.status}</span>
                  </div>
                  <div className="mt-1 truncate text-sm text-muted-foreground">{m.text ?? "(медиа без текста)"}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{timeLabel(m.date)} · chat {m.chatId} · {m.chatType}</div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selected ? (
        <Card data-testid="tg-card">
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-base">{selected.from}</div>
                <div className="mt-0.5 text-sm text-muted-foreground">
                  chat {selected.chatId} ({selected.chatType}){selected.username ? ` · @${selected.username}` : ""} · {timeLabel(selected.date)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {!readOnly ? <label className="sr-only" htmlFor="tg-status">Статус сообщения</label> : null}
                {!readOnly ? <select
                  id="tg-status"
                  data-testid="tg-status"
                  className={FIELD}
                  value={selected.status}
                  onChange={(e) => updateMessage.mutate({ id: selected.id, patch: { status: e.target.value } }, { onError: (error) => setFeedback(`Не удалось изменить статус: ${error.message}`) })}
                >
                  {TG_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select> : <span className="text-sm text-muted-foreground">{selected.status}</span>}
              </div>
            </div>

            {selected.category ? (
              <div className="flex items-center gap-2" data-testid="tg-category">
                <Badge>Категория: {selected.category}</Badge>
                <span className="text-xs text-muted-foreground">
                  {selected.categorySource === "llm" ? "классификация LLM" : selected.categorySource === "scripted" ? "демо-классификация по ключевым словам, не LLM" : ""}
                </span>
              </div>
            ) : null}

            <div className="max-h-64 overflow-auto whitespace-pre-wrap rounded-sm border border-border bg-card p-3 text-sm" data-testid="tg-body">
              {selected.text ?? "(текст не распознан — только медиа)"}
            </div>

            {selected.attachments.length > 0 ? (
              <ul className="space-y-1 text-sm" data-testid="tg-attachments">
                {selected.attachments.map((a, i) => (
                  <li key={`${a.name}-${i}`}>
                    Медиа: {a.name} ({Math.max(1, Math.round(a.size / 1024))} КБ{a.data ? "" : " — крупнее лимита 10 МБ, содержимое не сохранено"})
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="space-y-2">
              <label className="text-sm text-muted-foreground" htmlFor="tg-lead">Привязка к лиду (можно отвязать или перепривязать)</label>
              {!readOnly ? <select
                id="tg-lead"
                data-testid="tg-lead"
                className={FIELD}
                value={selected.leadId ?? ""}
                onChange={(e) => updateMessage.mutate({ id: selected.id, patch: { leadId: e.target.value || null } }, { onError: (error) => setFeedback(`Не удалось изменить привязку: ${error.message}`) })}
              >
                <option value="">— без лида —</option>
                {(leads.data ?? []).map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select> : <p className="text-sm text-muted-foreground">{(leads.data ?? []).find((l) => l.id === selected.leadId)?.name ?? "— без лида —"}</p>}
            </div>

            {!readOnly ? <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" data-testid="tg-ai-summary" onClick={() => runAi("summary")} disabled={tgAi.isPending}>Саммари</Button>
              <Button variant="secondary" data-testid="tg-ai-classify" onClick={() => runAi("classify")} disabled={tgAi.isPending}>Классифицировать</Button>
              <label className="sr-only" htmlFor="tg-tone">Тон ответа</label>
              <select id="tg-tone" className={cn(FIELD, "w-40")} value={tone} onChange={(e) => setTone(e.target.value)}>
                <option value="деловой">Деловой</option>
                <option value="дружелюбный">Дружелюбный</option>
                <option value="короткий">Короткий</option>
              </select>
              <Button variant="secondary" data-testid="tg-ai-draft" onClick={() => runAi("draft")} disabled={tgAi.isPending}>Черновик ответа</Button>
            </div> : null}
            {!readOnly && aiNote ? <p className="text-xs text-muted-foreground" data-testid="tg-ai-note">{aiNote}</p> : null}

            {!readOnly ? <div className="space-y-2">
              <label className="text-sm text-muted-foreground" htmlFor="tg-reply">Ответ (через бота)</label>
              <textarea
                id="tg-reply"
                data-testid="tg-reply"
                className="min-h-28 w-full rounded-sm border border-input bg-card p-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                placeholder="Текст ответа (можно сгенерировать черновик); не чаще 1 сообщения в 3 секунды"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
              />
              <div className="flex items-center gap-2">
                <Button data-testid="tg-send" onClick={sendReply} disabled={tgReply.isPending || !reply.trim()}>
                  {tgReply.isPending ? "Отправляю…" : "Ответить"}
                </Button>
                {feedback ? <span className="text-xs text-muted-foreground" data-testid="tg-feedback">{feedback}</span> : null}
              </div>
            </div> : <p className="text-sm text-muted-foreground">Роль «Наблюдатель» — только чтение.</p>}
            {feedback ? <p role="alert" className="text-xs text-muted-foreground" data-testid="tg-feedback">{feedback}</p> : null}
          </CardContent>
        </Card>
      ) : (
        <Card data-testid="tg-card-empty">
          <EmptyState title="Сообщение не выбрано" hint="Выберите сообщение слева — здесь появятся текст, медиа и ответ." />
        </Card>
      )}
    </div>
  );
}
