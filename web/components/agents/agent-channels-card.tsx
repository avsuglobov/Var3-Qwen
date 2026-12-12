"use client";

import { useState } from "react";
import { Plus, Route, Trash2 } from "lucide-react";
import { ChannelChip } from "@/components/agents/channel-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/state";
import type { Agent, Channel } from "@/lib/schemas";
import { useRoutingRules, useUpdateRoutingRules, type RoutingRuleView } from "@/lib/api/routing-hooks";
import { cn } from "@/lib/utils";

// Волна 5 (Шаг 20): + vk — нативный Callback API сообщества (уточнение — ID сообщества).
// Волна 6 (Шаг 22): + widget — веб-виджет (мастер первого запуска ведёт его на сотрудника правилом).
const CHANNEL_LABELS: Record<RoutingRuleView["channel"], string> = { telegram: "Telegram", email: "Почта", hook: "Вебхук", widget: "Веб-виджет", vk: "ВКонтакте", avito: "Авито" };

/** Описания каналов для формы добавления правила: поле уточнения и подсказка-плейсхолдер. */
const SCOPE_FIELDS: Record<RoutingRuleView["channel"], { field: keyof RoutingRuleView; label: string; placeholder: string }> = {
  telegram: { field: "chatId", label: "Chat id (пусто — любой чат)", placeholder: "например, 555 или bot1" },
  email: { field: "fromAddress", label: "Адрес отправителя (пусто — любой)", placeholder: "например, client@example.com" },
  hook: { field: "hookId", label: "Id вебхука (пусто — любой)", placeholder: "например, wh-1" },
  widget: { field: "accountId", label: "Уточнения нет — правило ловит весь виджет", placeholder: "оставьте пустым" },
  vk: { field: "accountId", label: "ID сообщества (пусто — любое)", placeholder: "например, 210345678" },
  avito: { field: "accountId", label: "userId профиля Авито (пусто — любой)", placeholder: "например, 1234567" }
};

/** Короткое описание правила для строки списка: канал + уточнение + ключевые слова. */
function ruleSummary(rule: RoutingRuleView): string {
  const parts: string[] = [CHANNEL_LABELS[rule.channel]];
  const scope = (rule.botId ?? rule.chatId ?? rule.accountId ?? rule.fromAddress ?? rule.hookId ?? "").trim();
  if (scope) parts.push(scope);
  if (rule.keywords.length > 0) parts.push(`слова: ${rule.keywords.join(", ")}`);
  return parts.join(" · ");
}

/**
 * Вкладка «Каналы» (Волна 1, Шаг 2): подключённые каналы сотрудника и правила маршрутизации,
 * которые направляют входящие обращения (Telegram/почта/вебхуки) именно этому сотруднику.
 * Добавление/удаление правила — прямо здесь (PUT /api/routing/rules, права администратора
 * проверяет сервер); агент по умолчанию задаётся блоком маршрутизации.
 */
export function AgentChannelsCard({ agent, channels }: { agent: Agent; channels: readonly Channel[] }) {
  const rulesQ = useRoutingRules();
  const save = useUpdateRoutingRules();
  const [adding, setAdding] = useState(false);
  const [channel, setChannel] = useState<RoutingRuleView["channel"]>("telegram");
  const [scope, setScope] = useState("");
  const [keywords, setKeywords] = useState("");

  const block = rulesQ.data ?? { rules: [] as RoutingRuleView[] };
  const mine = block.rules.filter((r) => r.agentId === agent.id);
  const isDefault = block.defaultAgentId === agent.id;

  const toggleAdding = (): void => {
    setAdding((v) => !v);
    setScope("");
    setKeywords("");
  };

  const addRule = (): void => {
    const scopeField = SCOPE_FIELDS[channel].field;
    const value = scope.trim();
    const rule: RoutingRuleView = {
      id: `rr-${Date.now().toString(36)}`,
      channel,
      keywords: keywords.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20),
      agentId: agent.id,
      ...(value ? { [scopeField]: value } : {})
    };
    save.mutate({ rules: [...block.rules, rule], ...(block.defaultAgentId ? { defaultAgentId: block.defaultAgentId } : {}) });
    toggleAdding();
  };

  const removeRule = (id: string): void =>
    save.mutate({ rules: block.rules.filter((r) => r.id !== id), ...(block.defaultAgentId ? { defaultAgentId: block.defaultAgentId } : {}) });

  const connected = channels.filter((c) => agent.channels.includes(c.id));
  const modeButton = (id: RoutingRuleView["channel"], label: string) => (
    <button
      type="button"
      aria-pressed={channel === id}
      data-testid={`routing-channel-${id}`}
      onClick={() => setChannel(id)}
      className={cn(
        "transition-ui inline-flex h-8 items-center rounded-chip border px-3 text-[13px] font-medium",
        channel === id ? "border-ring bg-accent-soft text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      <h3 className="section-label">Каналы подключения</h3>
      {connected.length === 0 ? (
        <EmptyState title="Каналы не подключены" hint="Подключите канал, чтобы сотрудник отвечал клиентам." />
      ) : (
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {connected.map((c) => <ChannelChip key={c.id} channel={c} />)}
        </div>
      )}

      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h4 className="section-label flex items-center gap-1.5">
            <Route className="size-3.5 shrink-0" aria-hidden />
            Маршрутизация входящих
          </h4>
          {isDefault && <Badge className="text-xs">Сотрудник по умолчанию</Badge>}
          <Button variant="secondary" size="sm" onClick={toggleAdding} aria-expanded={adding} data-testid="routing-add">
            <Plus aria-hidden />
            {adding ? "Отмена" : "Добавить правило"}
          </Button>
        </div>

        {adding && (
          <div className="space-y-2 rounded-sm bg-muted p-3" data-testid="routing-form">
            <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label="Канал правила">
              {modeButton("telegram", "Telegram")}
              {modeButton("email", "Почта")}
              {modeButton("hook", "Вебхук")}
              {modeButton("vk", "ВКонтакте")}
              {modeButton("avito", "Авито")}
            </div>
            <div className="grid gap-2">
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                {SCOPE_FIELDS[channel].label}
                <input
                  type="text"
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                  placeholder={SCOPE_FIELDS[channel].placeholder}
                  aria-label={SCOPE_FIELDS[channel].label}
                  data-testid="routing-scope"
                  className="h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
                />
              </label>
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                Ключевые слова через запятую (пусто — любые обращения канала)
                <input
                  type="text"
                  value={keywords}
                  onChange={(e) => setKeywords(e.target.value)}
                  placeholder="например, тариф, цена, счёт"
                  aria-label="Ключевые слова правила маршрутизации"
                  data-testid="routing-keywords"
                  className="h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
                />
              </label>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={addRule} aria-busy={save.isPending} data-testid="routing-save">
                Сохранить правило
              </Button>
              <span className="text-xs text-muted-foreground">Правило направит обращения этого канала сотруднику «{agent.name}»</span>
            </div>
          </div>
        )}

        {rulesQ.isPending ? (
          <p className="text-[13px] text-muted-foreground">Загрузка правил…</p>
        ) : mine.length === 0 ? (
          <p className="text-[13px] text-muted-foreground" data-testid="agent-rules-empty">
            Правил нет: этому сотруднику уходят только обращения по умолчанию (если он назначен агентом по умолчанию в блоке маршрутизации).
          </p>
        ) : (
          <ul className="space-y-1.5" aria-label={`Правила маршрутизации сотрудника ${agent.name}`} data-testid="agent-rules">
            {mine.map((rule) => (
              <li key={rule.id} data-rule={rule.id} data-testid="routing-rule-row" className="flex min-w-0 flex-wrap items-center gap-2 rounded-sm bg-muted px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate text-[13px]">{ruleSummary(rule)}</span>
                <button
                  type="button"
                  onClick={() => removeRule(rule.id)}
                  aria-label={`Убрать правило ${ruleSummary(rule)}`}
                  data-testid="routing-remove"
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-chip border border-border text-muted-foreground transition-ui hover:text-foreground"
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">
          Правила проверяются по порядку: канал и уточнение (бот/чат, аккаунт/отправитель, вебхук) + любое из ключевых слов в тексте; первое совпавшее — назначает сотрудника, остальные обращения уходят агенту по умолчанию.
        </p>
      </div>

      {save.isError && (
        <p role="alert" className="text-[13px] text-critical">
          Не удалось сохранить правила маршрутизации: {save.error.message}
        </p>
      )}
    </div>
  );
}
