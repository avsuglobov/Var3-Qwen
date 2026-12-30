"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BarChart3, BookOpen, Check, Code, FileText, Globe, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/state";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { Agent, KnowledgeSource } from "@/lib/schemas";
import { useKnowledgeSources, useUpdateAgent } from "@/lib/api/hooks";
import { OWN_KNOWLEDGE_TITLE, sourceStatusTone, sourceTypeOf, type SourceType } from "@/lib/selectors/storage";
import { cn } from "@/lib/utils";

const SOURCE_ICON: Record<SourceType, typeof FileText> = {
  pdf: FileText,
  docx: FileText,
  xlsx: BarChart3,
  web: Globe,
  api: Code
};

/** Чекбокс источника: квадрат-рамка с галочкой (токены палитры, контраст WCAG AA). */
function SourceCheckbox({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-4.5 shrink-0 items-center justify-center rounded-sm border",
        checked ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"
      )}
    >
      {checked && <Check className="size-3" />}
    </span>
  );
}

/** Русская плюрализация: 1 тезис, 2–4 тезиса, 5+ тезисов. */
function thesesLabel(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  const word = mod10 === 1 && mod100 !== 11 ? "тезис" : mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14) ? "тезиса" : "тезисов";
  return `${n} ${word}`;
}

function SourceRow({
  source,
  checked,
  selectable,
  onToggle
}: {
  source: KnowledgeSource;
  checked: boolean;
  selectable: boolean;
  onToggle?: () => void;
}) {
  const Icon = SOURCE_ICON[sourceTypeOf(source.type)];
  const contentCount = Array.isArray(source.content) ? source.content.length : 0;
  const row = (
    <>
      {selectable && <SourceCheckbox checked={checked} />}
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{source.name}</span>
      {contentCount > 0 ? (
        <Badge className="shrink-0 text-xs" variant="outline">
          {thesesLabel(contentCount)}
        </Badge>
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground">тезисов нет</span>
      )}
      <Badge className="shrink-0 text-xs" variant="outline">
        {sourceStatusTone(source.status) === "status" ? <span className="size-1.5 rounded-full bg-status" aria-hidden /> : null}
        {source.status || "—"}
      </Badge>
    </>
  );
  if (!selectable) {
    return (
      <li data-source={source.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-sm border border-border bg-card px-2.5 py-1.5">
        {row}
      </li>
    );
  }
  return (
    <li data-source={source.id}>
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={onToggle}
        className="flex min-w-0 w-full flex-wrap items-center gap-2 rounded-sm border border-border bg-card px-2.5 py-1.5 text-left transition-ui hover:border-ring"
        data-testid="knowledge-source-row"
      >
        {row}
      </button>
    </li>
  );
}

/**
 * Вкладка «Знания» (Волна 1, Шаги 1 и 4): режим базы знаний сотрудника — «Вся база знаний»
 * или «Выбранные документы» (поиск + чекбоксы источников), личные тезисы сотрудника и
 * тумблер «Искать в интернете» (веб-поиск через поискового провайдера воркспейса).
 * Сохранение — useUpdateAgent (PUT /api/collections/agents/:id, patch
 * knowledgeScope/knowledgeSourceIds/webSearch).
 */
export function AgentKnowledgeCard({ agent }: { agent: Agent }) {
  const sourcesQ = useKnowledgeSources();
  const update = useUpdateAgent();
  const [search, setSearch] = useState("");
  const scope = agent.knowledgeScope === "selected" ? "selected" : "all";
  const selected = agent.knowledgeSourceIds ?? [];
  const sources = useMemo(() => sourcesQ.data ?? [], [sourcesQ.data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? sources.filter((s) => s.name.toLowerCase().includes(q)) : sources;
  }, [sources, search]);

  const toggleSource = (id: string): void => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    update.mutate({ id: agent.id, patch: { knowledgeSourceIds: next } });
  };
  const setScope = (next: "all" | "selected"): void => update.mutate({ id: agent.id, patch: { knowledgeScope: next } });

  const modeButton = (id: "all" | "selected", label: string) => (
    <button
      type="button"
      aria-pressed={scope === id}
      data-testid={`knowledge-scope-${id}`}
      onClick={() => setScope(id)}
      className={cn(
        "transition-ui inline-flex h-8 items-center rounded-chip border px-3 text-[13px] font-medium",
        scope === id ? "border-ring bg-accent-soft text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground"
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      <h2 className="section-label">База знаний сотрудника</h2>

      <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label="Режим базы знаний" data-testid="knowledge-mode">
        {modeButton("all", "Вся база знаний")}
        {modeButton("selected", "Выбранные документы")}
        <span className="text-xs text-muted-foreground" data-testid="knowledge-count">
          {scope === "all"
            ? `Отвечает по всем ${sources.length} источникам раздела «Хранилище»`
            : `Выбрано источников: ${selected.length} из ${sources.length}`}
        </span>
      </div>

      {/* Волна 1 (Шаг 4): тумблер веб-поиска — при отсутствии ответа в базе сотрудник ищет
          в интернете через поискового провайдера воркспейса (Настройки → API); запрос
          обезличивается (ПДн), результаты — недоверенный контент с цитированием URL. */}
      <div className="flex items-center justify-between gap-3 rounded-sm border border-border bg-card px-3 py-2.5" data-testid="agent-websearch">
        <div className="min-w-0">
          <div className="text-[13.5px] font-medium">Искать в интернете</div>
          <div className="text-xs text-muted-foreground">
            При отсутствии ответа в базе — поиск в вебе через поискового провайдера воркспейса (Настройки → API); запрос обезличивается, в ответе сотрудник обязан сослаться на URL источника.
          </div>
        </div>
        <Switch
          checked={agent.webSearch === true}
          onCheckedChange={(v) => update.mutate({ id: agent.id, patch: { webSearch: v } })}
          label="Искать в интернете"
          testId="agent-websearch-toggle"
        />
      </div>

      {/* Волна 2 (Шаг 7): тумблер «Онлайн-запись» — сотрудник видит свободные окна «Календаря»
          воркспейса и бронирует слоты инструментом bookSlot после подтверждения клиента
          (событие в календаре + лид в CRM; согласование — по правилу «Онлайн-запись»). */}
      <div className="flex items-center justify-between gap-3 rounded-sm border border-border bg-card px-3 py-2.5" data-testid="agent-booking">
        <div className="min-w-0">
          <div className="text-[13.5px] font-medium">Онлайн-запись на встречу</div>
          <div className="text-xs text-muted-foreground">
            Сотрудник видит свободные окна «Календаря» (10:00–19:00, час), предлагает их клиенту и бронирует слот после подтверждения; публичная запись — /book/&lt;workspace&gt;.
          </div>
        </div>
        <Switch
          checked={agent.booking === true}
          onCheckedChange={(v) => update.mutate({ id: agent.id, patch: { booking: v } })}
          label="Онлайн-запись"
          testId="agent-booking-toggle"
        />
      </div>
      {update.isError ? (
        <p role="alert" className="text-[13px] text-critical">Не удалось сохранить настройку: {update.error.message}</p>
      ) : null}

      {scope === "selected" && (
        <div className="space-y-2">
          <label className="flex h-9 min-w-0 items-center gap-2 rounded-sm border border-input bg-card px-2.5">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск по названию документа…"
              aria-label="Поиск по названиям источников знаний"
              data-testid="knowledge-search"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </label>
          {sourcesQ.isPending ? (
            <Skeleton className="h-20 rounded-sm" />
          ) : filtered.length === 0 ? (
            <EmptyState variant="no-results" title="Источники не найдены" hint="Измените поисковый запрос — список источников берётся из раздела «Хранилище»." />
          ) : (
            <ul className="space-y-1.5" aria-label="Источники базы знаний">
              {filtered.map((s) => (
                <SourceRow key={s.id} source={s} checked={selected.includes(s.id)} selectable onToggle={() => toggleSource(s.id)} />
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            В ответ сотруднику идут только тезисы выбранных источников (плюс личные тезисы ниже); в ответах сотрудник ссылается на источник: «Название документа».
          </p>
        </div>
      )}

      {scope === "all" && sources.length > 0 && (
        <ul className="space-y-1.5" aria-label="Источники базы знаний" data-testid="knowledge-source-list">
          {sources.map((s) => (
            <SourceRow key={s.id} source={s} checked={false} selectable={false} />
          ))}
        </ul>
      )}

      <div>
        <h3 className="section-label flex items-center gap-1.5">
          <BookOpen className="size-3.5 shrink-0" aria-hidden />
          {OWN_KNOWLEDGE_TITLE}
        </h3>
        {agent.knowledge.length === 0 ? (
          <EmptyState variant="section-empty" title="Личных тезисов пока нет" hint="Они задаются в мастере создания сотрудника и всегда входят в базу знаний." />
        ) : (
          <ul className="space-y-2">
            {agent.knowledge.map((k) => (
              <li key={k} className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="inline-flex h-7 min-w-0 items-center gap-1.5 rounded-chip border border-border bg-card px-2.5 text-xs font-medium">{k}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Button variant="secondary" size="sm" asChild>
        <Link href="/storage">Вести базу знаний в «Хранилище»</Link>
      </Button>
    </div>
  );
}
