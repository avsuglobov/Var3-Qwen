"use client";

import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { useAgents, useLeads, useMailAi, useMailPoll, useMailReply, useUpdateEmail, type MailAiAction } from "@/lib/api/hooks";
import { MAIL_STATUSES, type Email } from "@/lib/schemas";
import { INBOX_RESPONDER_LABELS } from "@/lib/selectors/unified-inbox";
import { cn } from "@/lib/utils";

/**
 * Карточка письма единого «Диалогов» (R5, пункт 5; до этого — вкладка «Почта» этапа 21):
 * тело и вложения, статус «Новое / В работе / Обработано», привязка к лиду, AI-функции
 * (саммари, классификация, черновик ответа) и отправка ответа через SMTP. Источники
 * AI-ответов помечены честно: «демо…, не LLM» или модель провайдера. Кнопка «Проверить
 * почту сейчас» — в шапке карточки (опрос канала, к списку переписки не относится).
 * Волна 1 (Шаг 2): ручное переназначение AI-сотрудника (select «AI-сотрудник») — AI-функции
 * письма работают от роли и инструкции назначенного сотрудника.
 */

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

function timeLabel(ms: number): string {
  return new Date(ms).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function MailDetail({ email, onBack, readOnly = false }: { email: Email; onBack?: () => void; readOnly?: boolean }) {
  const leads = useLeads();
  const agents = useAgents();
  const updateEmail = useUpdateEmail();
  const mailAi = useMailAi();
  const mailReply = useMailReply();
  const mailPoll = useMailPoll();
  const [reply, setReply] = useState("");
  const [tone, setTone] = useState("деловой");
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const runAi = (action: MailAiAction) => {
    setAiNote(null);
    mailAi.mutate(
      { id: email.id, action, ...(action === "draft" ? { tone } : {}) },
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
    mailReply.mutate(
      { id: email.id, text: reply.trim() },
      {
        onSuccess: (res) => {
          setReply("");
          setFeedback(`Ответ отправлен на ${res.to}`);
        },
        onError: (e) => setFeedback(e.message)
      }
    );
  };

  return (
    <Card data-testid="mail-card">
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            {/* Этап 2: на мобильной ширине (<lg) список скрыт — «назад» возвращает к списку диалогов. */}
            {onBack ? (
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="К списку диалогов" data-testid="mail-back" onClick={onBack}>
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
            ) : null}
            <div className="min-w-0">
              <div className="truncate text-base">{email.subject ?? "(без темы)"}</div>
              <div className="mt-0.5 text-sm text-muted-foreground">
                {email.from} → {email.to} · {timeLabel(email.date)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!readOnly ? <Button
              variant="secondary"
              size="sm"
              data-testid="mail-poll-now"
              disabled={mailPoll.isPending}
              onClick={() =>
                mailPoll.mutate(undefined, {
                  onSuccess: (res) => {
                    const err = Object.values(res.errors)[0];
                    setFeedback(err ? `Проверка почты: ${err}` : `Проверка почты завершена — новых писем ${res.fetched}, лидов создано ${res.leadsCreated}`);
                  },
                  onError: (e) => setFeedback(e.message)
                })
              }
            >
              {mailPoll.isPending ? "Проверяю…" : "Проверить почту сейчас"}
            </Button> : null}
            {!readOnly ? <>
              <label className="sr-only" htmlFor="mail-status">Статус письма</label>
              <select
                id="mail-status"
                data-testid="mail-status"
                className={FIELD}
                value={email.status}
                onChange={(e) => updateEmail.mutate({ id: email.id, patch: { status: e.target.value } }, { onError: (error) => setFeedback(`Не удалось изменить статус: ${error.message}`) })}
              >
                {MAIL_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </> : <span className="text-sm text-muted-foreground">{email.status}</span>}
            {/* Кто отвечает (R5, пункт 5) — независимое поле, отдельно от статуса;
                хранится в прежнем хранилище (коллекция emails), общего стора нет. */}
            {!readOnly ? <>
              <label className="sr-only" htmlFor="mail-responder">Кто отвечает</label>
              <select
                id="mail-responder"
                data-testid="mail-responder"
                aria-label="Кто отвечает"
                className={cn(FIELD, "w-44")}
                value={email.responder ?? "ai"}
                onChange={(e) => updateEmail.mutate({ id: email.id, patch: { responder: e.target.value } }, { onError: (error) => setFeedback(`Не удалось изменить настройку ответа: ${error.message}`) })}
              >
                {Object.entries(INBOX_RESPONDER_LABELS).map(([v, label]) => (
                  <option key={v} value={v}>{label}</option>
                ))}
              </select>
              <label className="sr-only" htmlFor="mail-agent">AI-сотрудник</label>
              <select
                id="mail-agent"
                data-testid="mail-agent"
                aria-label="AI-сотрудник"
                className={cn(FIELD, "w-48")}
                value={email.agentId ?? ""}
                onChange={(e) => updateEmail.mutate({ id: email.id, patch: { agentId: e.target.value || null } }, { onError: (error) => setFeedback(`Не удалось назначить AI-сотрудника: ${error.message}`) })}
              >
                <option value="">Не назначен</option>
                {(agents.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </> : <span className="text-xs text-muted-foreground">{INBOX_RESPONDER_LABELS[email.responder ?? "ai"]}</span>}
          </div>
        </div>

        {email.category ? (
          <div className="flex items-center gap-2" data-testid="mail-category">
            <Badge>Категория: {email.category}</Badge>
            <span className="text-xs text-muted-foreground">
              {email.categorySource === "llm" ? "классификация LLM" : email.categorySource === "scripted" ? "демо-классификация по ключевым словам, не LLM" : ""}
            </span>
          </div>
        ) : null}

        <div className="max-h-64 overflow-auto whitespace-pre-wrap rounded-sm border border-border bg-card p-3 text-sm" data-testid="mail-body">
          {email.body ?? "(тело письма не распознано — вложения и HTML-письма показываются частично)"}
        </div>

        {email.attachments.length > 0 ? (
          <ul className="space-y-1 text-sm" data-testid="mail-attachments">
            {email.attachments.map((a, i) => (
              <li key={`${a.name}-${i}`}>
                Вложение: {a.name} ({Math.max(1, Math.round(a.size / 1024))} КБ{a.data ? "" : " — крупнее лимита, содержимое не сохранено"})
              </li>
            ))}
          </ul>
        ) : null}

        <div className="space-y-2">
          <label className="text-sm text-muted-foreground" htmlFor="mail-lead">Привязка к лиду</label>
          {leads.isError ? (
            <ErrorState message={`Не удалось загрузить лиды: ${leads.error.message}`} onRetry={() => void leads.refetch()} />
          ) : readOnly ? (
            <p className="text-sm text-muted-foreground">{leads.data?.find((l) => l.id === email.leadId)?.name ?? (email.leadId ? "Лид не найден в загруженном списке" : "— без лида —")}</p>
          ) : (
            <select
              id="mail-lead"
              data-testid="mail-lead"
              className={FIELD}
              value={email.leadId ?? ""}
              onChange={(e) => updateEmail.mutate({ id: email.id, patch: { leadId: e.target.value || null } }, { onError: (error) => setFeedback(`Не удалось изменить привязку: ${error.message}`) })}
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
            <Button variant="secondary" data-testid="mail-ai-summary" onClick={() => runAi("summary")} disabled={mailAi.isPending}>Саммари</Button>
            <Button variant="secondary" data-testid="mail-ai-classify" onClick={() => runAi("classify")} disabled={mailAi.isPending}>Классифицировать</Button>
            <label className="sr-only" htmlFor="mail-tone">Тон ответа</label>
            <select id="mail-tone" className={cn(FIELD, "w-40")} value={tone} onChange={(e) => setTone(e.target.value)}>
              <option value="деловой">Деловой</option>
              <option value="дружелюбный">Дружелюбный</option>
              <option value="короткий">Короткий</option>
            </select>
            <Button variant="secondary" data-testid="mail-ai-draft" onClick={() => runAi("draft")} disabled={mailAi.isPending}>Черновик ответа</Button>
          </div>
          {aiNote ? <p className="text-xs text-muted-foreground" data-testid="mail-ai-note">{aiNote}</p> : null}
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground" htmlFor="mail-reply">Ответ</label>
            <textarea
              id="mail-reply"
              data-testid="mail-reply"
              className="min-h-28 w-full rounded-sm border border-input bg-card p-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
              placeholder="Текст ответа (можно сгенерировать черновик)"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
            />
            <div className="flex items-center gap-2">
              <Button data-testid="mail-send" onClick={sendReply} disabled={mailReply.isPending || !reply.trim()}>
                {mailReply.isPending ? "Отправляю…" : "Ответить"}
              </Button>
            </div>
          </div>
        </> : <p className="text-sm text-muted-foreground">Роль «Наблюдатель» — только чтение.</p>}
        {feedback ? <p role="status" aria-live="polite" className="text-xs text-muted-foreground" data-testid="mail-feedback">{feedback}</p> : null}
      </CardContent>
    </Card>
  );
}

/** Карточка-заглушка, когда письмо ещё не выбрано. */
export function MailDetailEmpty() {
  return (
    <Card data-testid="mail-card-empty">
      <EmptyState title="Письмо не выбрано" hint="Выберите письмо в списке слева — здесь появятся текст, вложения и ответ." />
    </Card>
  );
}
