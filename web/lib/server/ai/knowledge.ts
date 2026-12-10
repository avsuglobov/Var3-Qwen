import { getServerStore } from "@/lib/server/store";
import { queryTokens } from "@/lib/server/search";
import { OWN_KNOWLEDGE_TITLE } from "@/lib/selectors/storage";

/**
 * Волна 1, Шаг 1: подбор базы знаний AI-сотрудника с привязкой к источникам.
 *
 * Что входит в ответ сотруднику:
 *  - личные тезисы сотрудника (agent.knowledge, задаются в мастере создания) — всегда,
 *    без релевантности: пользователь настроил их явно;
 *  - тезисы источников базы знаний воркспейса (коллекция KNOWLEDGE_SOURCES, поле content):
 *    при knowledgeScope "all" — из всех источников, при "selected" — только из выбранных
 *    (knowledgeSourceIds).
 *
 * Изоляция арендаторов: источники читаются через getServerStore().api.reference — снимок
 * воркспейса (kv-ключ с суффиксом @@ws:<id>), один и тот же путь для всех трёх драйверов
 * (file/sqlite/postgres); поиск по индексу не используется — у file/sqlite он мультитенантным
 * не является (см. store.ts driverSearch). Релевантность — локальный скоринг по токенам
 * реплики (queryTokens), без сети и без FTS.
 *
 * Каждый тезис несёт заголовок источника — он попадает в <knowledge_base> промпта
 * (buildSystemPrompt) и в требование цитирования «(источник: «Название документа»)»,
 * а id тезиса — в трассировку шлюза (sourceIds: ks:<id> или agent:<n>).
 */

/** Один тезис базы знаний с привязкой к источнику. */
export interface KnowledgeEntry {
  /** Идентификатор для трассировки: `ks:<id источника>` или `agent:<номер>` для личных тезисов. */
  sourceId: string;
  /** Заголовок источника для цитаты в промпте. */
  title: string;
  /** Текст тезиса (одна строка <knowledge_base>). */
  text: string;
}

export type KnowledgeScope = "all" | "selected";

export interface AgentKnowledgeInput {
  /** Личные тезисы сотрудника (agent.knowledge). */
  knowledge: readonly string[];
  knowledgeScope?: KnowledgeScope | null;
  knowledgeSourceIds?: readonly string[] | null;
}

/** Лимит тезисов источников в промпте (личные тезисы не режутся — они настроены явно). */
export const SOURCE_ENTRIES_LIMIT = 12;

/** Личные тезисы сотрудника: без релевантности, в исходном порядке. */
function ownEntries(knowledge: readonly string[]): KnowledgeEntry[] {
  return knowledge
    .map((t) => (typeof t === "string" ? t.trim() : ""))
    .filter(Boolean)
    .map((text, i) => ({ sourceId: `agent:${i + 1}`, title: OWN_KNOWLEDGE_TITLE, text }));
}

/**
 * Скоринг тезиса по токенам реплики: число совпавших токенов (подстрока без регистра).
 * 0 — тезис не по теме, но остаётся кандидатом (демо-объёмы малы).
 */
function entryScore(text: string, tokens: readonly string[]): number {
  if (tokens.length === 0) return 0;
  const lower = text.toLowerCase();
  return tokens.reduce((acc, t) => (lower.includes(t) ? acc + 1 : acc), 0);
}

/**
 * Ранжирование тезисов источников: с совпадением токенов реплики — вперёд (стабильно,
 * исходный порядок сохраняется внутри группы), затем остальные; срез до SOURCE_ENTRIES_LIMIT.
 * Личные тезисы (первый аргумент) не ранжируются и не режутся.
 */
export function rankSourceEntries(
  own: readonly KnowledgeEntry[],
  sources: readonly KnowledgeEntry[],
  message: string,
  limit: number = SOURCE_ENTRIES_LIMIT
): KnowledgeEntry[] {
  const tokens = queryTokens(message);
  if (tokens.length === 0 || sources.length <= limit) return sources.slice(0, limit);
  const scored = sources.map((e, i) => ({ e, score: entryScore(e.text, tokens), i }));
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return scored.slice(0, limit).map((s) => s.e);
}

/**
 * Сбор базы знаний сотрудника в текущем workspace-контексте. Ошибка чтения снимка
 * (fault-инъекция в тестах, недоступный драйвер) не роняет ответ: используются только
 * личные тезисы — честное деградирование вместо выдуманного знания.
 */
export async function collectAgentKnowledge(agent: AgentKnowledgeInput, message = ""): Promise<KnowledgeEntry[]> {
  const own = ownEntries(agent.knowledge);
  const sourceEntries: KnowledgeEntry[] = [];
  try {
    const sources = await getServerStore().api.reference.knowledgeSources();
    const scope: KnowledgeScope = agent.knowledgeScope === "selected" ? "selected" : "all";
    const selected = new Set(agent.knowledgeSourceIds ?? []);
    for (const s of sources) {
      if (scope === "selected" && !selected.has(s.id)) continue;
      const content = Array.isArray(s.content) ? s.content : [];
      for (const text of content) {
        if (typeof text === "string" && text.trim()) sourceEntries.push({ sourceId: `ks:${s.id}`, title: s.name, text: text.trim() });
      }
    }
  } catch {
    // Честное деградирование: база источников недоступна — личные тезисы остаются.
  }
  return [...own, ...rankSourceEntries(own, sourceEntries, message)];
}
