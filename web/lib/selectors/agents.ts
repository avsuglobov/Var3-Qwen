import type { Agent, Stage, Lead } from "@/lib/schemas";
import type { AgentRole, AgentStatus } from "@/lib/types";

/**
 * Чистые функции раздела «AI-сотрудники» (этап 3, группа 1). Поведение перенесено из прототипа
 * (`../download/sections.js`, `db.js`): монограмма из названия, генерация id, счётчики воронки.
 */

export const ROLE_LABELS: Record<AgentRole, string> = { sales: "Продажи", support: "Поддержка", supply: "Снабжение", hr: "HR", rop: "РОП" };

/**
 * Подсказка счётчика «N / M агентов» в верхней панели (блок 4): поясняет, что считаются
 * активные сотрудники из настроенных. Используется и как title, и как aria-label —
 * у счётчика одинаковый смысл для мыши и скринридера.
 */
export function agentsCounterHint(online: number, total: number): string {
  if (total <= 0) return "Агенты ещё не настроены";
  if (online >= total) return `Активны все ${total} настроенных агентов`;
  if (online <= 0) return `Активны 0 из ${total} настроенных агентов — все отключены`;
  return `Активны ${online} из ${total} настроенных агентов — остальные отключены`;
}

/**
 * Статус не передаётся только цветом: точка + текстовая подпись.
 * Критичный цвет — только у точки (не у мелкого текста, особенно в тёмной теме).
 */
export const STATUS_META: Record<AgentStatus, { label: string; dotClass: string; textClass: string }> = {
  // П.6 этапа 12: «В сети»/«Ожидание»/«Не в сети» — нейтральные (нейтральная точка,
  // обычный текст); цвет «опасность» — только у «Критично»
  online: { label: "В сети", dotClass: "bg-foreground", textClass: "text-foreground" },
  idle: { label: "Ожидание", dotClass: "bg-muted-foreground", textClass: "text-muted-foreground" },
  error: { label: "Критично", dotClass: "bg-critical", textClass: "text-foreground" },
  offline: { label: "Не в сети", dotClass: "bg-border", textClass: "text-muted-foreground" }
};

/** Монограмма: первые буквы до двух слов без пунктуации; если слов нет — «AI» (правило этапа 3 вместо «ИИ»). */
export function monogramFromName(name: string): string {
  const letters = name
    .replace(/[^A-Za-zА-Яа-яЁё0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0] ?? "")
    .join("")
    .toUpperCase();
  return letters || "AI";
}

/** id вида «ag-new-N»: сначала длина списка, конфликты пропускаются (как в мастере прототипа). */
export function nextAgentId(agents: readonly Pick<Agent, "id">[]): string {
  let n = agents.length + 1;
  while (agents.some((a) => a.id === `ag-new-${n}`)) n++;
  return `ag-new-${n}`;
}

export interface WizardAgentInput {
  name: string;
  role: AgentRole;
  instruction: string;
  knowledge: string[];
  channels: Agent["channels"];
  /** Волна 3 (Шаг 11): шаблон «Администратор онлайн-записи» — включить инструмент bookSlot. */
  booking?: boolean;
}

/** Новый сотрудник из мастера: те же значения по умолчанию, что в прототипе (sections.js, wizardModal). */
export function buildAgentFromWizard(input: WizardAgentInput, existing: readonly Agent[]): Agent {
  return {
    id: nextAgentId(existing),
    name: input.name,
    role: input.role,
    status: "idle",
    channels: input.channels,
    funnelId: null,
    monogram: monogramFromName(input.name),
    summary: "Создан в мастере.",
    instruction: input.instruction.trim() || "Инструкция не задана.",
    knowledge: input.knowledge,
    // Волна 1 (Шаг 1): новый сотрудник отвечает по всей базе знаний воркспейса;
    // сузить до выбранных документов можно на вкладке «Знания».
    knowledgeScope: "all",
    knowledgeSourceIds: [],
    funnel: [],
    // Промпт 1.1, Шаг 3/3: безопасный режим по умолчанию — действия ИИ требуют одобрения
    // менеджера («approve»), а не «auto»: в пилоте ИИ не отправляет непроверенные ответы
    // и не запускает действия без подтверждения человека.
    approvals: [{ action: "Любые действия ИИ", mode: "approve", note: "Требует одобрения менеджера" }],
    // Волна 3 (Шаг 11): шаблон «Администратор онлайн-записи» предзаполняет тумблер bookSlot.
    ...(input.booking ? { booking: true } : {})
  };
}

export interface FunnelColumn {
  stage: Stage;
  count: number;
}

/** Столбцы воронки сотрудника: стадия + число лидов этой воронки на стадии (как на вкладке «Воронка»). */
export function funnelColumns(funnelId: string, stages: readonly Stage[], leads: readonly Lead[]): FunnelColumn[] {
  return stages.map((stage) => ({ stage, count: leads.filter((l) => l.stageId === stage.id && l.funnelId === funnelId).length }));
}
