"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChannelGlyph } from "@/components/agents/channel-icon";
import { contextStatus } from "@/lib/selectors/dialogs";
import { MAIL_STATUSES, type Channel, type Conversation } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/** Панель контекста диалога (как в прототипе): кто обратился, канал, история, данные клиента, следующий шаг.
 *  Правка приёмки этапа 12 (п.7): выбор статуса обработки («Новое» и др.) живёт здесь —
 *  в шапке переписки он больше не переносится на вторую строку (при нехватке места). */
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
  return (
    // Панель «Кто обратился» — плоская колонка без скругления и заливки (правка приёмки):
    // линия-разделитель с тредом — левая граница колонки (xl:border-l в conversations-view).
    <div className={cn("flex min-w-0 flex-col gap-4 p-4", className)} data-testid="chat-context">
      <section>
        <h3 className="section-label">Кто обратился</h3>
        <p className="mt-1.5 truncate text-[13.5px] font-semibold">{ctx.who}</p>
      </section>
      <section>
        <h3 className="section-label">Канал</h3>
        <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-sm">
          {channel ? <ChannelGlyph name={channel.icon} /> : null}
          <span className="truncate">{ctx.channel}</span>
        </p>
      </section>
      <section>
        <h3 className="section-label">История</h3>
        <p className="mt-1.5 text-[12.5px] text-muted-foreground">{ctx.history}</p>
      </section>
      <section>
        <h3 className="section-label">Данные клиента</h3>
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
          <h3 className="section-label">Статус обработки</h3>
          <label className="sr-only" htmlFor="chat-status">Статус обработки диалога</label>
          <select
            id="chat-status"
            data-testid="chat-status"
            aria-label="Статус обработки диалога"
            className="mt-1.5 h-7 rounded-sm border border-input bg-card px-1.5 text-xs focus-visible:outline-2 focus-visible:outline-ring"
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
      <section className="mt-auto border-t border-border pt-3">
        <h3 className="section-label">Следующий шаг</h3>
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
