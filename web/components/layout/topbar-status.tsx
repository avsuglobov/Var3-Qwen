"use client";

import Link from "next/link";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useNavIndicators } from "@/lib/hooks/use-nav-indicators";
import { useShellStats } from "@/lib/api/hooks";
import { agentsCounterHint } from "@/lib/selectors/agents";
import { ru } from "@/lib/i18n/ru";
import { cn } from "@/lib/utils";

/**
 * Точка состояния каналов в шапке («Тёплая редакция»): блок «Состояние» из сайдбара
 * перенесён сюда — одна точка-кнопка и меню со списком каналов (ИИ, Telegram, Почта, CRM).
 * Этап 10 «Догон до макетов» (A3): счётчик агентов переехал сюда из шапки — строка
 * «N / M агентов» с подсказкой над списком каналов (role="group" — валидный ребёнок menu).
 * Точка: ok — status, есть ошибка — critical, только не проверявшиеся — muted; состояние
 * не только цветом: ошибка — в доступном имени («Есть ошибка связи»), подробности — в
 * списке. Ссылки ведут туда, где канал настраивается: ИИ и CRM → «Каналы и интеграции»,
 * Telegram и Почта → соответствующие вкладки «Настроек». Состояний нет (данные не
 * загружены или роль без доступа к разделам настройки) — точки нет вовсе (у наблюдателя
 * и счётчика агентов в шапке нет — честно).
 */
export function TopbarStatus() {
  const indicators = useNavIndicators();
  const statuses = indicators.status;
  const { agentsOnline, agentsTotal } = useShellStats();
  const agentsLoaded = agentsOnline !== undefined && agentsTotal !== undefined;
  const agentsHint = agentsLoaded ? agentsCounterHint(agentsOnline ?? 0, agentsTotal ?? 0) : ru.topbar.agentsLoading;
  const items = ([
    { key: "ai", label: ru.sidebar.statusAi, status: statuses.ai, href: "/integrations" },
    { key: "telegram", label: ru.sidebar.statusTelegram, status: statuses.telegram, href: "/settings?tab=telegram" },
    { key: "mail", label: ru.sidebar.statusMail, status: statuses.mail, href: "/settings?tab=mail" },
    { key: "crm", label: ru.sidebar.statusCrm, status: statuses.crm, href: "/integrations" }
  ] as const).filter((it) => it.status !== null);

  if (items.length === 0) return null;

  const hasError = items.some((it) => it.status?.state === "error");
  const anyOk = items.some((it) => it.status?.state === "ok");
  const dotClass = hasError ? "bg-critical" : anyOk ? "bg-status" : "bg-muted-foreground";
  // Доступное имя различает состояния словами (не только цветом), подробности — в меню.
  const stateWord = hasError ? ru.status.hasError : anyOk ? ru.status.allOk : ru.status.notChecked;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="transition-ui inline-flex size-8 shrink-0 items-center justify-center rounded-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          aria-label={`${ru.status.title}: ${stateWord}`}
          title={`${ru.status.title}: ${stateWord}`}
          aria-haspopup="menu"
          data-testid="topbar-status"
          data-state={hasError ? "error" : anyOk ? "ok" : "idle"}
        >
          <span className={cn("size-2 rounded-chip", dotClass)} aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {/* Счётчик агентов — из шапки в поповер состояния (этап 10, A3) */}
        <div
          className="font-data flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-xs text-muted-foreground"
          role="group"
          aria-label={agentsHint}
          title={agentsHint}
          data-testid="topbar-agents"
        >
          <span>{ru.status.agents}</span>
          <span>
            {agentsLoaded ? `${agentsOnline} / ${agentsTotal}` : `${ru.topbar.loading} / ${ru.topbar.loading}`}
          </span>
        </div>
        <div className="px-3 py-2 text-xs text-muted-foreground" role="presentation">
          {ru.status.title}
        </div>
        {items.map((it) => {
          const st = it.status!;
          const isError = st.state === "error";
          return (
            <DropdownMenuItem asChild key={it.key}>
              <Link href={it.href} className="gap-2" data-testid="topbar-status-row" data-channel={it.key} data-state={st.state} title={st.reason}>
                <span
                  className={cn("size-2 shrink-0 rounded-chip", st.state === "ok" ? "bg-status" : st.state === "error" ? "bg-critical" : "bg-muted-foreground")}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate">
                  {it.label}
                  {isError ? <span className="ml-1 text-critical-text">{ru.sidebar.statusError}</span> : null}
                </span>
              </Link>
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuItem asChild>
          <Link href="/integrations" className="gap-2 text-primary" data-testid="topbar-status-open">
            {ru.status.openIntegrations}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
