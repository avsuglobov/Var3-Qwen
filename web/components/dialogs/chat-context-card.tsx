"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChannelGlyph } from "@/components/agents/channel-icon";
import { contextStatus } from "@/lib/selectors/dialogs";
import { useAddConversationNote, useCrmSync, useResendCsat } from "@/lib/api/hooks";
import { MAIL_STATUSES, type Channel, type Conversation } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/**
 * Панель контекста диалога (как в прототипе): кто обратился, канал, история, данные клиента, следующий шаг.
 * Правка приёмки этапа 12 (п.7): выбор статуса обработки («Новое» и др.) живёт здесь —
 * в шапке переписки он больше не переносится на вторую строку (при нехватке места).
 * Волна 4 (Шаг 17): у закрытого диалога — кнопка «Отправить запрос оценки повторно»
 * (оценка ещё не поставлена; кулдаун от спама на сервере — честный текст ошибки в панели).
 */
export function ChatContextCard({ conv, channels, leadHref, className, onStatusChange, statusReadOnly = false }: {
  conv: Conversation;
  channels: readonly Channel[];
  /** Ссылка на лида в CRM (этап 3, группа 3): /crm?lead=…, если у контакта есть лид. */
  leadHref?: string;
  className?: string;
  /** Смена статуса обработки (п.7 этапа 12): передаётся из списка диалогов; нет — селект скрыт. */
  onStatusChange?: (status: Conversation["status"]) => void;
  statusReadOnly?: boolean;
}) {
  const channel = channels.find((ch) => ch.id === conv.channel);
  const ctx = conv.context;
  const closed = conv.status === "Обработано";
  const resend = useResendCsat();
  const note = useAddConversationNote();
  const crmSync = useCrmSync();
  const [crmText, setCrmText] = useState<{ text: string; ok: boolean; url?: string } | null>(null);
  const [csatText, setCsatText] = useState<{ text: string; ok: boolean } | null>(null);
  const [noteText, setNoteText] = useState("");
  const [noteStatus, setNoteStatus] = useState<{ text: string; ok: boolean } | null>(null);

  const resendRating = () => {
    setCsatText(null);
    resend.mutate(
      { source: "chat", conversationId: conv.id },
      {
        onSuccess: (d) => setCsatText({ text: d.message, ok: true }),
        onError: (e) => setCsatText({ text: e.message, ok: false })
      }
    );
  };

  // Волна 5 (Шаг 19): ручная «Отправить в CRM» — идемпотентно (повтор — примечание, не дубль).
  const sendToCrm = () => {
    setCrmText(null);
    crmSync.mutate(
      { conversationId: conv.id },
      {
        onSuccess: (d) => setCrmText({ text: `${d.created ? "Создана запись в CRM" : "Примечание добавлено в CRM"}: ${d.detail}`, ok: true, url: d.externalUrl }),
        onError: (e) => setCrmText({ text: e.message, ok: false })
      }
    );
  };

  const saveNote = () => {
    if (!noteText.trim()) return;
    setNoteStatus(null);
    note.mutate(
      { id: conv.id, text: noteText },
      {
        onSuccess: (d) => {
          setNoteText("");
          const skipped = d.skipped.length > 0 ? ` Упоминания без учётной записи пропущены: ${d.skipped.join(", ")}.` : "";
          setNoteStatus({ text: `Заметка сохранена${d.mentioned.length > 0 ? `, уведомлены: @${d.mentioned.join(", @")}` : ""}.${skipped}`, ok: true });
        },
        onError: (e) => setNoteStatus({ text: e.message, ok: false })
      }
    );
  };
  return (
    // Панель «Кто обратился» — плоская колонка без скругления и заливки (правка приёмки):
    // линия-разделитель с тредом — левая граница колонки (xl:border-l в conversations-view).
    <div className={cn("flex min-w-0 flex-col gap-4 p-4", className)} data-testid="chat-context">
      <section>
        <h2 className="section-label">Кто обратился</h2>
        <p className="mt-1.5 truncate text-[13.5px] font-semibold">{ctx.who}</p>
      </section>
      <section>
        <h2 className="section-label">Канал</h2>
        <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-sm">
          {channel ? <ChannelGlyph name={channel.icon} /> : null}
          <span className="truncate">{ctx.channel}</span>
        </p>
      </section>
      <section>
        <h2 className="section-label">История</h2>
        <p className="mt-1.5 text-[12.5px] text-muted-foreground">{ctx.history}</p>
      </section>
      <section>
        <h2 className="section-label">Данные клиента</h2>
        <dl className="mt-1.5 grid min-w-0 grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12.5px]">
          <dt className="text-muted-foreground">Файлы</dt>
          <dd>{ctx.files}</dd>
          <dt className="text-muted-foreground">Статус</dt>
          <dd data-testid="chat-context-status">{contextStatus(conv.mode)}</dd>
        </dl>
      </section>
      {/* П.7 этапа 12: статус обработки диалога — здесь, не в шапке переписки */}
      {onStatusChange ? (
        <section>
          <h2 className="section-label">Статус обработки</h2>
          <label className="sr-only" htmlFor="chat-status">Статус обработки диалога</label>
          <select
            id="chat-status"
            data-testid="chat-status"
            aria-label="Статус обработки диалога"
            className="mt-1.5 h-7 max-lg:h-11 rounded-sm border border-input bg-card px-1.5 text-xs focus-visible:outline-2 focus-visible:outline-ring"
            value={conv.status ?? "Новое"}
            disabled={statusReadOnly}
            title={statusReadOnly ? "Смена статуса недоступна: роль «Наблюдатель» — только чтение" : undefined}
            onChange={(e) => onStatusChange(e.target.value as Conversation["status"])}
          >
            {MAIL_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </section>
      ) : null}
      {/* Волна 4 (Шаг 17): повторный запрос оценки у закрытого диалога */}
      {closed && onStatusChange ? (
        <section>
          <h2 className="section-label">Оценка качества</h2>
          <Button
            variant="secondary"
            size="sm"
            className="mt-1.5 w-full"
            onClick={resendRating}
            disabled={resend.isPending}
            data-testid="chat-csat-resend"
          >
            {resend.isPending ? "Отправка…" : "Отправить запрос оценки повторно"}
          </Button>
          {csatText ? (
            <p
              role={csatText.ok ? "status" : "alert"}
              className={cn("mt-1.5 text-[12px]", csatText.ok ? "text-muted-foreground" : "text-destructive")}
              data-testid="chat-csat-resend-status"
              aria-live="polite"
            >
              {csatText.text}
            </p>
          ) : null}
        </section>
      ) : null}
      {/* Волна 4 (Шаг 17): внутренние заметки команды с @упоминаниями (клиенту не отправляются) */}
      {onStatusChange ? (
        <section>
          <h2 className="section-label">Внутренние заметки</h2>
          {(conv.notes ?? []).length > 0 ? (
            <ul className="mt-1.5 space-y-2" data-testid="chat-notes-list">
              {(conv.notes ?? []).map((n) => (
                <li key={n.id} className="rounded-sm border border-border bg-muted px-2 py-1.5" data-testid="chat-note-item">
                  <p className="whitespace-pre-wrap text-[12.5px]">{n.text}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {n.authorLogin} · {new Date(n.at).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                    {n.mentions.length > 0 ? ` · @${n.mentions.join(", @")}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-[12px] text-muted-foreground">Заметок пока нет — здесь команда оставляет пометки, клиент их не видит.</p>
          )}
          <label className="sr-only" htmlFor="chat-note">Внутренняя заметка (можно @упомянуть коллегу по логину)</label>
          <textarea
            id="chat-note"
            className="mt-1.5 min-h-16 w-full rounded-sm border border-input bg-card px-2.5 py-1.5 text-[12.5px] focus-visible:outline-2 focus-visible:outline-ring"
            placeholder="Заметка для команды; @логин — упомянуть коллегу"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            data-testid="chat-note-input"
          />
          <Button
            variant="secondary"
            size="sm"
            className="mt-1.5 w-full"
            onClick={saveNote}
            disabled={note.isPending || !noteText.trim()}
            data-testid="chat-note-save"
          >
            {note.isPending ? "Сохранение…" : "Добавить заметку"}
          </Button>
          {noteStatus ? (
            <p
              role={noteStatus.ok ? "status" : "alert"}
              className={cn("mt-1.5 text-[12px]", noteStatus.ok ? "text-muted-foreground" : "text-destructive")}
              data-testid="chat-note-status"
              aria-live="polite"
            >
              {noteStatus.text}
            </p>
          ) : null}
        </section>
      ) : null}
      {/* Волна 5 (Шаг 19): CRM — статус синхронизации + ручная отправка (manager+: onStatusChange != null) */}
      {onStatusChange ? (
        <section>
          <h2 className="section-label">CRM</h2>
          {conv.crmSync?.externalUrl ? (
            <p className="mt-1.5 text-[12.5px]" data-testid="chat-crm-sync">
              {conv.crmSync.status === "synced" ? "Синхронизировано" : "Ошибка синхронизации"}
              {conv.crmSync.externalUrl ? (
                <>
                  {" · "}
                  <a href={conv.crmSync.externalUrl} target="_blank" rel="noreferrer" className="underline" data-testid="chat-crm-link">
                    карточка в CRM
                  </a>
                </>
              ) : null}
              {conv.crmSync.status === "error" && conv.crmSync.error ? <span className="block text-destructive">{conv.crmSync.error}</span> : null}
            </p>
          ) : (
            <p className="mt-1.5 text-[12px] text-muted-foreground" data-testid="chat-crm-sync">
              Ещё не отправлено в CRM.
            </p>
          )}
          <Button variant="secondary" size="sm" className="mt-1.5 w-full" onClick={sendToCrm} disabled={crmSync.isPending} data-testid="chat-crm-send">
            {crmSync.isPending ? "Отправка…" : conv.crmSync?.externalId ? "Обновить в CRM (примечание)" : "Отправить в CRM"}
          </Button>
          {crmText ? (
            <p
              role={crmText.ok ? "status" : "alert"}
              className={cn("mt-1.5 text-[12px]", crmText.ok ? "text-muted-foreground" : "text-destructive")}
              data-testid="chat-crm-status"
              aria-live="polite"
            >
              {crmText.url ? (
                <>
                  {crmText.text}{" "}
                  <a href={crmText.url} target="_blank" rel="noreferrer" className="underline">
                    открыть в CRM
                  </a>
                </>
              ) : (
                crmText.text
              )}
            </p>
          ) : null}
        </section>
      ) : null}
      <section className="mt-auto border-t border-border pt-3">
        <h2 className="section-label">Следующий шаг</h2>
        <p className="mt-1.5 text-[13px]">{ctx.nextStep}</p>
        <Button asChild variant="secondary" size="sm" className="mt-2 w-full">
          <Link href={leadHref ?? "/crm"} data-testid="chat-open-crm">
            <ArrowRight aria-hidden />
            Открыть в CRM
          </Link>
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">{leadHref ? "Откроется инспектор связанного лида в CRM" : "Для этого контакта нет лида в CRM"}</p>
      </section>
    </div>
  );
}
