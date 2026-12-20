"use client";

import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { useAgents, useLeads, useResendCsat, useTgAi, useTgPoll, useTgReply, useUpdateTgMessage, type TgAiAction } from "@/lib/api/hooks";
import { TG_STATUSES, type TgMessage } from "@/lib/schemas";
import { INBOX_RESPONDER_LABELS } from "@/lib/selectors/unified-inbox";
import { cn } from "@/lib/utils";

/**
 * Карточка Telegram-сообщения единого «Диалогов» (R5, пункт 5; до этого — вкладка
 * «Telegram» этапа 22): текст и медиа, статус «Новое / В работе / Обработано», привязка
 * к лиду (перепривязка и отвязка вручную — решение этапа 22), AI-функции (саммари,
 * классификация, черновик ответа — каждую может выключить админ фиче-флагом) и отправка
 * ответа через бота (лимиты 60/час на бота, 1 сообщение / 3 с на чат — честная ошибка при
 * превышении). Источники AI-ответов помечены честно: «демо…, не LLM» или модель провайдера.
 * Кнопка «Проверить Telegram сейчас» — в шапке карточки (опрос канала, к списку не относится).
 * Волна 1 (Шаг 2): ручное переназначение AI-сотрудника (select «AI-сотрудник») — AI-функции
 * сообщения работают от роли и инструкции назначенного сотрудника.
 */

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

function timeLabel(ms: number): string {
  return new Date(ms).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function TelegramDetail({ message, onBack, readOnly = false }: { message: TgMessage; onBack?: () => void; readOnly?: boolean }) {
  const leads = useLeads();
  const agents = useAgents();
  const updateMessage = useUpdateTgMessage();
  const tgAi = useTgAi();
  const tgReply = useTgReply();
  const tgPoll = useTgPoll();
  const csatResend = useResendCsat();
  const [reply, setReply] = useState("");
  const [tone, setTone] = useState("деловой");
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [csatText, setCsatText] = useState<{ text: string; ok: boolean } | null>(null);

  const runAi = (action: TgAiAction) => {
    setAiNote(null);
    tgAi.mutate(
      { id: message.id, action, ...(action === "draft" ? { tone } : {}) },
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
    if (!reply.trim()) return;
    tgReply.mutate(
      { id: message.id, text: reply.trim() },
      {
        onSuccess: (res) => {
          setReply("");
          setFeedback(`Ответ отправлен в чат ${res.to}`);
        },
        onError: (e) => setFeedback(e.message)
      }
    );
  };

  /** Волна 4 (Шаг 14): одобрение черновика авто-ответа ИИ (правило «Ответ клиенту» в режиме approve). */
  const approveDraft = () => {
    tgReply.mutate(
      { id: message.id, approve: true },
      {
        onSuccess: (res) => setFeedback(`Черновик одобрен и отправлен в чат ${res.to}`),
        onError: (e) => setFeedback(e.message)
      }
    );
  };

  return (
    <Card data-testid="tg-card">
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            {/* Этап 2: на мобильной ширине (<lg) список скрыт — «назад» возвращает к списку диалогов. */}
            {onBack ? (
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="К списку диалогов" data-testid="tg-back" onClick={onBack}>
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
            ) : null}
            <div className="min-w-0">
              <div className="truncate text-base">{message.from}</div>
              <div className="mt-0.5 text-sm text-muted-foreground">
                chat {message.chatId} ({message.chatType}){message.username ? ` · @${message.username}` : ""} · {timeLabel(message.date)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!readOnly ? <Button
              variant="secondary"
              size="sm"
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
            {!readOnly ? <>
              <label className="sr-only" htmlFor="tg-status">Статус сообщения</label>
              <select
                id="tg-status"
                data-testid="tg-status"
                className={FIELD}
                value={message.status}
                onChange={(e) => updateMessage.mutate({ id: message.id, patch: { status: e.target.value } }, { onError: (error) => setFeedback(`Не удалось изменить статус: ${error.message}`) })}
              >
                {TG_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </> : <span className="text-sm text-muted-foreground">{message.status}</span>}
            {/* Кто отвечает (R5, пункт 5) — независимое поле, отдельно от статуса;
                хранится в прежнем хранилище (коллекция tg-messages), общего стора нет. */}
            {!readOnly ? <>
              <label className="sr-only" htmlFor="tg-responder">Кто отвечает</label>
              <select
                id="tg-responder"
                data-testid="tg-responder"
                aria-label="Кто отвечает"
                className={cn(FIELD, "w-44")}
                value={message.responder ?? "ai"}
                onChange={(e) => updateMessage.mutate({ id: message.id, patch: { responder: e.target.value } }, { onError: (error) => setFeedback(`Не удалось изменить настройку ответа: ${error.message}`) })}
              >
                {Object.entries(INBOX_RESPONDER_LABELS).map(([v, label]) => (
                  <option key={v} value={v}>{label}</option>
                ))}
              </select>
              <label className="sr-only" htmlFor="tg-agent">AI-сотрудник</label>
              <select
                id="tg-agent"
                data-testid="tg-agent"
                aria-label="AI-сотрудник"
                className={cn(FIELD, "w-48")}
                value={message.agentId ?? ""}
                onChange={(e) => updateMessage.mutate({ id: message.id, patch: { agentId: e.target.value || null } }, { onError: (error) => setFeedback(`Не удалось назначить AI-сотрудника: ${error.message}`) })}
              >
                <option value="">Не назначен</option>
                {(agents.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </> : <span className="text-xs text-muted-foreground">{INBOX_RESPONDER_LABELS[message.responder ?? "ai"]}</span>}
          </div>
        </div>

        {message.category ? (
          <div className="flex items-center gap-2" data-testid="tg-category">
            <Badge>Категория: {message.category}</Badge>
            <span className="text-xs text-muted-foreground">
              {message.categorySource === "llm" ? "классификация LLM" : message.categorySource === "scripted" ? "демо-классификация по ключевым словам, не LLM" : ""}
            </span>
          </div>
        ) : null}

        {/* Волна 4 (Шаг 17): повторный запрос оценки у закрытого сообщения Telegram */}
        {!readOnly && message.status === "Обработано" ? (
          <div className="flex flex-wrap items-center gap-2" data-testid="tg-csat-resend-block">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setCsatText(null);
                csatResend.mutate(
                  { source: "telegram", tgMessageId: message.id },
                  {
                    onSuccess: (d) => setCsatText({ text: d.message, ok: true }),
                    onError: (e) => setCsatText({ text: e.message, ok: false })
                  }
                );
              }}
              disabled={csatResend.isPending}
              data-testid="tg-csat-resend"
            >
              {csatResend.isPending ? "Отправка…" : "Отправить запрос оценки повторно"}
            </Button>
            {csatText ? (
              <span
                role={csatText.ok ? "status" : "alert"}
                className={cn("text-xs", csatText.ok ? "text-muted-foreground" : "text-destructive")}
                data-testid="tg-csat-resend-status"
              >
                {csatText.text}
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="max-h-64 overflow-auto whitespace-pre-wrap rounded-sm border border-border bg-card p-3 text-sm" data-testid="tg-body">
          {message.text ?? "(текст не распознан — только медиа)"}
        </div>

        {message.attachments.length > 0 ? (
          <ul className="space-y-1 text-sm" data-testid="tg-attachments">
            {message.attachments.map((a, i) => (
              <li key={`${a.name}-${i}`}>
                Медиа:{" "}
                {/* Волна 3 (Шаг 12): содержимое в blob-хранилище воркспейса — прямая ссылка скачивания. */}
                {a.data ? (
                  <a
                    className="transition-ui underline decoration-dotted hover:text-foreground"
                    href={`data:${a.contentType || "application/octet-stream"};base64,${a.data}`}
                    download={a.name}
                    data-testid="tg-attachment-link"
                  >
                    {a.name}
                  </a>
                ) : (
                  <span className="text-muted-foreground">{a.name}</span>
                )}{" "}
                ({Math.max(1, Math.round(a.size / 1024))} КБ{a.data ? "" : " — крупнее лимита 10 МБ, содержимое не сохранено"})
              </li>
            ))}
          </ul>
        ) : null}

        <div className="space-y-2">
          <label className="text-sm text-muted-foreground" htmlFor="tg-lead">Привязка к лиду (можно отвязать или перепривязать)</label>
          {leads.isError ? (
            <ErrorState message={`Не удалось загрузить лиды: ${leads.error.message}`} onRetry={() => void leads.refetch()} />
          ) : readOnly ? (
            <p className="text-sm text-muted-foreground">{leads.data?.find((l) => l.id === message.leadId)?.name ?? (message.leadId ? "Лид не найден в загруженном списке" : "— без лида —")}</p>
          ) : (
            <select
              id="tg-lead"
              data-testid="tg-lead"
              className={FIELD}
              value={message.leadId ?? ""}
              onChange={(e) => updateMessage.mutate({ id: message.id, patch: { leadId: e.target.value || null } }, { onError: (error) => setFeedback(`Не удалось изменить привязку: ${error.message}`) })}
            >
              <option value="">— без лида —</option>
              {(leads.data ?? []).map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          )}
        </div>

        {!readOnly ? <>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" data-testid="tg-ai-summary" onClick={() => runAi("summary")} disabled={tgAi.isPending}>Саммари</Button>
            <Button variant="secondary" data-testid="tg-ai-classify" onClick={() => runAi("classify")} disabled={tgAi.isPending}>Классифицировать</Button>
            <label className="sr-only" htmlFor="tg-tone">Тон ответа</label>
            <select id="tg-tone" className={cn(FIELD, "w-40")} value={tone} onChange={(e) => setTone(e.target.value)}>
              <option value="деловой">Деловой</option>
              <option value="дружелюбный">Дружелюбный</option>
              <option value="короткий">Короткий</option>
            </select>
            <Button variant="secondary" data-testid="tg-ai-draft" onClick={() => runAi("draft")} disabled={tgAi.isPending}>Черновик ответа</Button>
          </div>
          {aiNote ? <p className="text-xs text-muted-foreground" data-testid="tg-ai-note">{aiNote}</p> : null}

        {/* Волна 4 (Шаг 14): черновик авто-ответа ИИ (правило «Ответ клиенту» в режиме approve) —
            ожидает одобрения менеджера; кнопка отправляет текст черновика клиенту через бота. */}
        {!readOnly && message.aiDraft ? (
          <div className="space-y-2 rounded-sm border border-border bg-muted/40 p-3" data-testid="tg-ai-draft-block">
            <div className="text-xs font-medium">Черновик ответа ИИ — ожидает одобрения менеджера</div>
            <div className="max-h-40 overflow-auto whitespace-pre-wrap text-sm" data-testid="tg-ai-draft">{message.aiDraft}</div>
            <Button size="sm" data-testid="tg-approve-draft" onClick={approveDraft} disabled={tgReply.isPending}>
              {tgReply.isPending ? "Отправляю…" : "Одобрить и отправить"}
            </Button>
          </div>
        ) : null}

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
          </div>
        </div> : <p className="text-sm text-muted-foreground">Роль «Наблюдатель» — только чтение.</p>}
        </> : <p className="text-sm text-muted-foreground">Роль «Наблюдатель» — только чтение.</p>}
        {feedback ? <p role="status" aria-live="polite" className="text-xs text-muted-foreground" data-testid="tg-feedback">{feedback}</p> : null}
      </CardContent>
    </Card>
  );
}

/** Карточка-заглушка, когда сообщение ещё не выбрано. */
export function TelegramDetailEmpty() {
  return (
    <Card data-testid="tg-card-empty">
      <EmptyState title="Сообщение не выбрано" hint="Выберите сообщение в списке слева — здесь появятся текст, медиа и ответ." />
    </Card>
  );
}
