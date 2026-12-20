"use client";

import { PageHeader } from "@/components/layout/page-header";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { ChatContextCard } from "@/components/dialogs/chat-context-card";
import { ChatThread } from "@/components/dialogs/chat-thread";
import { MailDetail, MailDetailEmpty } from "@/components/dialogs/mail-detail";
import { TelegramDetail, TelegramDetailEmpty } from "@/components/dialogs/telegram-detail";
import { ChannelGlyph } from "@/components/agents/channel-icon";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { useAgents, useAuthStatus, useChannels, useConversations, useEmails, useLeads, useTgMessages, useUpdateConversation } from "@/lib/api/hooks";
import {
  buildUnifiedInbox,
  filterInboxNeedHuman,
  filterInboxUnanswered,
  filterUnifiedInbox,
  resolveSelectedInboxItem,
  INBOX_RESPONDER_LABELS,
  INBOX_SOURCE_LABELS,
  INBOX_SOURCES,
  INBOX_STATUSES,
  type ConversationListItem,
  type InboxSemanticFilter,
  type InboxSource,
  type InboxStatus
} from "@/lib/selectors/unified-inbox";
import type { Channel, Conversation } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/**
 * Раздел «Диалоги» (этап 3, группа 2; R5, пункт 5): единый список поверх существующих
 * источников — чатов, писем почты и Telegram-сообщений — через view-model
 * ConversationListItem (lib/selectors/unified-inbox.ts) и адаптеры. Чипы фильтра канала
 * (Все / Чаты / Почта / Telegram) и фильтр статуса; статусы остаются в прежних хранилищах
 * (conversations / emails / tg-messages), общего стора нет. Вебхуки и события шины в
 * список не входят. Заголовок на странице один. Детали выбранной переписки — прежние
 * компоненты: тред чата с контекстом, карточка письма, карточка Telegram — действия
 * «Саммари», «Классифицировать», «Черновик ответа» сохранены. На мобильных показывается
 * список или переписка (кнопка «назад»), панель контекста — от lg.
 */
export function ConversationsView() {
  const auth = useAuthStatus();
  const readOnly = auth.isPending || auth.isError || !auth.data || (auth.data.mode !== "open" && (!auth.data.user?.role || auth.data.user.role === "viewer"));
  const conversations = useConversations();
  const channels = useChannels();
  const agents = useAgents();
  const emails = useEmails();
  const tgMessages = useTgMessages();
  const leads = useLeads();
  const [status, setStatus] = useState<InboxStatus | "all">("all");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  /* П.7 этапа 12: ошибка смены статуса в панели «Кто обратился» (асинхронная, честная) */
  const [statusError, setStatusError] = useState(false);
  const updateConv = useUpdateConversation();
  // Мобильный режим: список ↔ деталь (для чатов «назад» рисует ChatThread).
  const [pane, setPane] = useState<"list" | "detail">("list");
  // R6, блок B: подпункты сайдбара ведут с ?filter=need-human|unanswered; «mine» в URL может
  // прийти, но фильтра «Мои» честно не существует (нет поля назначения) — он игнорируется.
  // R6, блок C: виджет «Источники» ведёт с ?source=chat|mail|telegram — чип канала включён сразу.
  const searchParams = useSearchParams();
  const router = useRouter();
  const rawFilter = searchParams.get("filter");
  const semantic: InboxSemanticFilter | null =
    rawFilter === "need-human" || rawFilter === "unanswered" ? rawFilter : null;
  const resetSemantic = () => router.replace("/dialogs");
  const spSource = searchParams.get("source");
  const [source, setSource] = useState<InboxSource | "all">(
    spSource === "chat" || spSource === "mail" || spSource === "telegram" ? spSource : "all"
  );

  const loading = conversations.isPending || channels.isPending || agents.isPending || emails.isPending || tgMessages.isPending;
  const error = conversations.isError || channels.isError || agents.isError || emails.isError || tgMessages.isError
    ? conversations.error ?? channels.error ?? agents.error ?? emails.error ?? tgMessages.error
    : null;

  const allItems = loading
    ? []
    : buildUnifiedInbox({ chats: conversations.data ?? [], emails: emails.data ?? [], telegram: tgMessages.data ?? [] });
  const channelStatus = filterUnifiedInbox(allItems, source, status);
  // Семантический фильтр подпункта (тот же предикат, что у счётчиков сайдбара, блок A/B).
  const visible =
    semantic === "need-human"
      ? filterInboxNeedHuman(channelStatus)
      : semantic === "unanswered"
        ? filterInboxUnanswered(channelStatus, { chats: conversations.data ?? [], emails: emails.data ?? [], telegram: tgMessages.data ?? [] })
        : channelStatus;
  const selected: ConversationListItem | null = resolveSelectedInboxItem(visible, selectedKey);
  const selectedChat: Conversation | null =
    selected?.source === "chat" ? (conversations.data ?? []).find((c) => c.id === selected.id) ?? null : null;
  const selectedEmail = selected?.source === "mail" ? (emails.data ?? []).find((e) => e.id === selected.id) ?? null : null;
  const selectedTg = selected?.source === "telegram" ? (tgMessages.data ?? []).find((m) => m.id === selected.id) ?? null : null;

  const retry = () => {
    void conversations.refetch(); void channels.refetch(); void agents.refetch(); void emails.refetch(); void tgMessages.refetch();
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-col space-y-6 lg:min-h-[calc(100dvh-var(--topbar-h)-28px)]">
      <PageHeader title="Диалоги" description="Единый inbox: чаты, письма и Telegram" />
      {readOnly ? <p className="text-[13px] text-muted-foreground" data-testid="inbox-readonly-hint" role={auth.isError || !auth.data ? "alert" : "status"}>{auth.isError || !auth.data ? "Не удалось определить права. Действия в диалогах временно отключены." : auth.isPending ? "Проверяем права доступа. Действия временно отключены." : "Роль «Наблюдатель» — режим чтения."}</p> : null}

      {loading ? (
        <div className="min-w-0" aria-busy="true" aria-label="Загрузка диалогов">
          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
            <Skeleton className="h-80" />
            <Skeleton className="h-80" />
          </div>
        </div>
      ) : error ? (
        <ErrorState message={error.message} onRetry={retry} />
      ) : (
        <div className="grid min-w-0 flex-1 items-stretch gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className={cn("min-w-0 space-y-2", pane === "detail" && "hidden lg:block")} data-testid="inbox-pane-list">
            <InboxFilters source={source} status={status} onSource={setSource} onStatus={setStatus} counts={allItems} />
            {semantic ? (
              <div className="flex items-center justify-between gap-2 rounded-sm border border-border bg-muted px-2.5 py-1.5 text-[13px]" data-testid="inbox-semantic-filter">
                <span className="min-w-0 truncate text-muted-foreground">
                  Фильтр: {semantic === "need-human" ? "Требуют человека" : "Без ответа"}
                </span>
                <button
                  type="button"
                  className="transition-ui inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-muted-foreground hover:text-foreground"
                  onClick={resetSemantic}
                  aria-label="Сбросить фильтр"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </div>
            ) : null}
            {visible.length === 0 ? (
              <Card data-testid="inbox-empty">
                <EmptyState
                  title={allItems.length === 0 ? "Диалогов пока нет" : "Под фильтр ничего не попало"}
                  hint={
                    allItems.length === 0
                      ? "Входящие обращения клиентов появятся здесь, когда AI-сотрудник начнёт отвечать."
                      : "Смените канал или статус — список показывает только то, что подходит под оба фильтра."
                  }
                />
              </Card>
            ) : (
              <ul className="space-y-2" data-testid="inbox-list">
                {visible.map((it) => (
                  <InboxRow
                    key={it.key}
                    item={it}
                    channel={chatChannelOf(it, conversations.data ?? [], channels.data ?? [])}
                    active={selected?.key === it.key}
                    onSelect={() => { setSelectedKey(it.key); setPane("detail"); }}
                  />
                ))}
              </ul>
            )}
          </div>

          <div className={cn("flex min-w-0 flex-col space-y-4", pane === "list" && "hidden lg:flex")} data-testid="inbox-pane-detail">
            {selectedChat ? (
              <div
                className="grid min-w-0 flex-1 xl:grid-cols-[minmax(0,1fr)_248px]"
                // Колонки без общей скруглённой рамки, на всю высоту (растягиваются до одной);
                // тонкая линия-разделитель — левая граница правой колонки (xl:border-l;
                // divide-x в Tailwind v4 рисует линию и у предпоследнего ребёнка — лишняя на краю).
              >
                <ChatThread
                  conv={selectedChat}
                  channels={channels.data ?? []}
                  agentName={agents.data?.find((a) => a.id === selectedChat.agentId)?.name ?? "—"}
                  onBack={() => setPane("list")}
                  readOnly={readOnly}
                  className="xl:pr-4"
                />
                <ChatContextCard
                  className="hidden xl:flex xl:border-l xl:border-border xl:pl-4"
                  conv={selectedChat}
                  channels={channels.data ?? []}
                  /* П.7 этапа 12: смена статуса обработки — здесь, в панели «Кто обратился» */
                  onStatusChange={(status) => updateConv.mutate({ id: selectedChat.id, patch: { status } }, { onError: () => setStatusError(true), onSuccess: () => setStatusError(false) })}
                  statusReadOnly={readOnly}
                  leadHref={(() => {
                    const lead = (leads.data ?? []).find((l) => l.name === selectedChat.contactName);
                    return lead ? `/crm?lead=${lead.id}` : undefined;
                  })()}
                />
                {statusError ? (
                  <p className="hidden text-xs text-critical dark:text-foreground xl:block" role="status">
                    Не удалось сохранить статус — попробуйте ещё раз.
                  </p>
                ) : null}
                {/* Этап 2: на ширинах <xl панель контекста не пропадает — открывается
                    боковым Sheet по кнопке «Детали клиента» под тредом. */}
                <div className="xl:hidden">
                  <Sheet>
                    <SheetTrigger asChild>
                      <Button variant="secondary" size="sm" data-testid="chat-context-open">
                        Детали клиента
                      </Button>
                    </SheetTrigger>
                    <SheetContent
                      className="left-auto right-0 w-[min(360px,92vw)] overflow-y-auto border-l"
                      aria-describedby={undefined}
                    >
                      <SheetTitle className="px-4 pt-4 text-sm font-semibold">Детали клиента</SheetTitle>
                      <ChatContextCard
                        className="flex border-0"
                        conv={selectedChat}
                        channels={channels.data ?? []}
                        onStatusChange={(status) => updateConv.mutate({ id: selectedChat.id, patch: { status } }, { onError: () => setStatusError(true), onSuccess: () => setStatusError(false) })}
                        statusReadOnly={readOnly}
                        leadHref={(() => {
                          const lead = (leads.data ?? []).find((l) => l.name === selectedChat.contactName);
                          return lead ? `/crm?lead=${lead.id}` : undefined;
                        })()}
                      />
                      {statusError ? (
                        <p className="px-4 pb-2 text-xs text-critical dark:text-foreground" role="status">
                          Не удалось сохранить статус — попробуйте ещё раз.
                        </p>
                      ) : null}
                    </SheetContent>
                  </Sheet>
                </div>
              </div>
            ) : selectedEmail ? (
              <MailDetail key={selectedEmail.id} email={selectedEmail} onBack={() => setPane("list")} readOnly={readOnly} />
            ) : selectedTg ? (
              <TelegramDetail key={selectedTg.id} message={selectedTg} onBack={() => setPane("list")} readOnly={readOnly} />
            ) : selected?.source === "mail" ? (
              <MailDetailEmpty />
            ) : selected?.source === "telegram" ? (
              <TelegramDetailEmpty />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

/** Канал чата (имя + иконка справочника) для строки списка. */
function chatChannelOf(item: ConversationListItem, chats: readonly Conversation[], channels: readonly Channel[]): Channel | undefined {
  if (item.source !== "chat") return undefined;
  const conv = chats.find((c) => c.id === item.id);
  return conv ? channels.find((ch) => ch.id === conv.channel) : undefined;
}

/** Вкладки фильтра канала (Все / Чаты / Почта / Telegram) — текстовые с подчёркиванием активной (правка приёмки 2.6, макет), и фильтр статуса. */
function InboxFilters({ source, status, onSource, onStatus, counts }: {
  source: InboxSource | "all";
  status: InboxStatus | "all";
  onSource: (v: InboxSource | "all") => void;
  onStatus: (v: InboxStatus | "all") => void;
  counts: readonly ConversationListItem[];
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="flex min-w-0 items-center gap-3 border-b border-border" role="group" aria-label="Фильтр канала">
        <button
          type="button"
          data-testid="inbox-chip"
          data-source="all"
          aria-pressed={source === "all"}
          onClick={() => onSource("all")}
          className={cn(
            "transition-ui inline-flex h-8 items-center whitespace-nowrap border-b-2 px-1 text-sm",
            source === "all" ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          Все
        </button>
        {INBOX_SOURCES.map((s) => (
          <button
            key={s}
            type="button"
            data-testid="inbox-chip"
            data-source={s}
            aria-pressed={source === s}
            onClick={() => onSource(s)}
            className={cn(
              "transition-ui inline-flex h-8 items-center whitespace-nowrap border-b-2 px-1 text-sm",
              source === s ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {INBOX_SOURCE_LABELS[s]}
          </button>
        ))}
      </div>
      <label className="sr-only" htmlFor="inbox-status-filter">Фильтр статуса</label>
      <select
        id="inbox-status-filter"
        data-testid="inbox-status-filter"
        aria-label="Фильтр статуса"
        className="h-9 rounded-sm border border-input bg-card px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
        value={status}
        onChange={(e) => onStatus(e.target.value as InboxStatus | "all")}
      >
        <option value="all">Любой статус</option>
        {INBOX_STATUSES.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>
      <span className="text-xs text-muted-foreground" data-testid="inbox-count">
        {counts.length} {plural(counts.length)}
      </span>
    </div>
  );
}

/** «диалог / диалога / диалогов» для счётчика списка. */
function plural(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return "диалог";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "диалога";
  return "диалогов";
}

/** Строка единого списка: контакт, глиф источника, превью, время, статус и «Кто отвечает». */
function InboxRow({ item, channel, active, onSelect }: {
  item: ConversationListItem;
  channel: Channel | undefined;
  active: boolean;
  onSelect: () => void;
}) {
  const rowTestId = item.source === "chat" ? "chat-item" : item.source === "mail" ? "mail-item" : "tg-item";
  const nameTestId = item.source === "chat" ? "chat-item-name" : "inbox-contact";
  return (
    <li>
      <button
        type="button"
        data-testid={rowTestId}
        data-key={item.key}
        data-source={item.source}
        onClick={onSelect}
        aria-current={active ? "true" : undefined}
        className={cn(
          "w-full rounded-sm p-3 text-left transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
          active ? "bg-accent-soft" : "bg-card"
        )}
        // строки списка без рамки (правка приёмки 2.6); выделение — мягкая заливка accent-soft
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <SourceBadge source={item.source} channel={channel} />
            <span className="truncate text-sm" data-testid={nameTestId}>{item.contact}</span>
          </span>
          <span className="shrink-0 text-xs text-muted-foreground" data-testid="inbox-time">{item.timeText}</span>
        </div>
        <div className="mt-1 truncate text-sm text-muted-foreground" data-testid="inbox-preview">{item.preview}</div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span
            className="rounded-full bg-muted px-2 py-0.5 text-foreground"
            data-testid="inbox-status"
          >
            {item.status}
          </span>
          {/* Диалоги, ждущие человека (тот же предикат, что у счётчика сайдбара), —
              плашка «Нужен человек» вместо чипа «Кто отвечает» (правка приёмки, макет). */}
          {/* П.4.2 этапа 13: «Нужен человек» — цветом «опасность» (как срочное
              уведомление в колокольчике): точка bg-critical + текст критического токена. */}
          {item.responder === "human" && item.status !== "Обработано" ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-critical/10 px-2 py-0.5 text-critical dark:text-foreground"
              data-testid="inbox-need-human"
            >
              <span className="size-1.5 rounded-full bg-critical" aria-hidden />
              Нужен человек
            </span>
          ) : (
            <span className="rounded-full border border-border bg-card px-2 py-0.5 text-muted-foreground" data-testid="inbox-responder">
              {INBOX_RESPONDER_LABELS[item.responder]}
            </span>
          )}
        </div>
      </button>
    </li>
  );
}

/** Метка источника строки: глиф канала чата или короткое имя (Почта / Telegram) — не только цветом. */
function SourceBadge({ source, channel }: { source: InboxSource; channel: Channel | undefined }) {
  if (source === "chat") {
    return <span className="shrink-0 text-muted-foreground" title={channel?.name ?? "Чат"}><ChannelGlyph name={channel?.icon ?? "chat"} /></span>;
  }
  return (
    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground" data-testid="inbox-source">
      {INBOX_SOURCE_LABELS[source]}
    </span>
  );
}

