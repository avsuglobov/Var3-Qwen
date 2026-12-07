"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { useConversations, useEmails, useTgMessages } from "@/lib/api/hooks";
import { buildUnifiedInbox } from "@/lib/selectors/unified-inbox";
import { sourceRows } from "@/lib/selectors/overview";

/**
 * Виджет «Источники» (R6, блок C): диалоги по трём каналам единого списка — всего и «новых»
 * (тот же предикат статуса, что у счётчика сайдбара: у чата без поля статуса — честное «Новое»).
 * Строка канала ведёт в «Диалоги» с ?source= — страница откроется с включённым чипом канала.
 * Нулевой канал показывается с нулём (канал существует, диалогов нет — честно), не прячется.
 */
export function SourcesCard() {
  const chats = useConversations();
  const emails = useEmails();
  const telegram = useTgMessages();
  const loading = chats.isPending || emails.isPending || telegram.isPending;
  const error = chats.isError ? chats.error : emails.isError ? emails.error : telegram.isError ? telegram.error : null;
  const retry = () => { void chats.refetch(); void emails.refetch(); void telegram.refetch(); };

  const items = loading || error ? [] : buildUnifiedInbox({ chats: chats.data ?? [], emails: emails.data ?? [], telegram: telegram.data ?? [] });
  const rows = sourceRows(items);
  const total = rows.reduce((n, r) => n + r.total, 0);

  return (
    <Card className="border-0" data-testid="sources-card">
      <CardHeader>
        <CardTitle className="text-xl">Источники диалогов</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-2.5" aria-busy="true" aria-label="Загрузка источников">
            {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-7" />)}
          </div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={retry} />
        ) : total === 0 ? (
          <EmptyState title="Диалогов пока нет" hint="Подключите канал — обращения клиентов появятся здесь по источникам." />
        ) : (
          <ul className="space-y-1" data-testid="sources-rows">
            {rows.map((r) => (
              <li key={r.source}>
                <Link
                  href={`/dialogs?source=${r.source}`}
                  className="transition-ui flex min-w-0 items-center gap-3 rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
                  data-testid="sources-row"
                  data-source={r.source}
                >
                  <span className="min-w-0 flex-1 truncate">{r.label}</span>
                  {r.fresh > 0 ? (
                    <span className="shrink-0 text-[13px] font-medium text-primary" aria-hidden>
                      {r.fresh} новых
                    </span>
                  ) : null}
                  <span className="font-data w-8 shrink-0 text-right" aria-label={`${r.label}: всего ${r.total}`}>{r.total}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
