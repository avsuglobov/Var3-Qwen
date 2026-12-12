import { readRoutingBlock } from "@/lib/server/secrets";
import type { RoutingBlock, RoutingRule } from "@/lib/integrations/types";

/**
 * Волна 1, Шаг 2: маршрутизатор входящих обращений на AI-сотрудников. Одна функция —
 * resolveRouting — вызывается из всех входящих пайплайнов (telegramPollTick, mailPollTick,
 * POST /api/hook/<id>) и из действия createLead движка автоматизаций. Вход: канал + уточнения
 * (бот/чат, аккаунт/отправитель, вебхук) + текст обращения; выход: agentId и сработавшее
 * правило (для трассировки/журнала).
 *
 * Порядок: правила блока routing в secrets проверяются по порядку, первое совпавшее выигрывает;
 * совпадение = тот же канал + все заданные уточнения правила совпали (null — «любой») + текст
 * содержит любое из ключевых слов правила (пустой список — текст не проверяется, без регистра).
 * Правила с несуществующим agentId (сотрудник удалён) пропускаются, а не роняют приём.
 *
 * Фолбэки: defaultAgentId блока (если существует) → прежний дефолт (ag-sales / первый агент) →
 * «ag-sales». Изоляция арендаторов: блок читается из секретов текущего workspace-контекста
 * (readCredentials), как mail/telegram.
 */

export type RoutingChannel = "telegram" | "email" | "hook" | "widget" | "messenger" | "vk" | "avito";

export interface RoutingInput {
  channel: RoutingChannel;
  /** Текст обращения (реплика/тема+тело/JSON-тело вебхука) — для проверки ключевых слов. */
  text?: string | null;
  meta: {
    botId?: string;
    chatId?: string;
    accountId?: string;
    /** ВКонтакте (Волна 5, Шаг 20): ID сообщества, пришедший в событии Callback API. */
    groupId?: string;
    /** Авито (Волна 5, Шаг 21): user_id профиля продавца, на который пришло сообщение. */
    userId?: string;
    fromAddress?: string;
    hookId?: string;
  };
}

export interface RoutingDecision {
  /** Назначенный AI-сотрудник. */
  agentId: string;
  /** id сработавшего правила; null — фолбэк (правила не сработали). */
  ruleId: string | null;
}

const norm = (s: string | null | undefined): string => (s ?? "").trim().toLowerCase();

/** Проверка одного правила: канал + уточнения + ключевые слова. */
function ruleMatches(rule: RoutingRule, input: RoutingInput): boolean {
  if (rule.channel !== input.channel) return false;
  if (rule.botId && norm(rule.botId) !== norm(input.meta.botId)) return false;
  if (rule.chatId && norm(rule.chatId) !== norm(input.meta.chatId)) return false;
  // ВКонтакте: ID сообщества сравнивается с groupId инпута; Авито (Шаг 21) — с userId профиля
  // (или напрямую с accountId — универсальное уточнение).
  if (rule.accountId && norm(rule.accountId) !== norm(input.meta.accountId ?? input.meta.groupId ?? input.meta.userId)) return false;
  if (rule.fromAddress && norm(rule.fromAddress) !== norm(input.meta.fromAddress)) return false;
  if (rule.hookId && norm(rule.hookId) !== norm(input.meta.hookId)) return false;
  if (rule.keywords.length > 0) {
    const text = (input.text ?? "").toLowerCase();
    if (!rule.keywords.some((k) => k.trim() && text.includes(k.trim().toLowerCase()))) return false;
  }
  return true;
}

/**
 * Фолбэк-агент: defaultAgentId блока (если существует) → ag-sales → первый агент → «ag-sales».
 * agents — актуальный список сотрудников воркспейса (правила и дефолт с удалёнными agentId
 * пропускаются). block не передан — блок читается из секретов текущего workspace-контекста.
 */
export function fallbackAgentId(agents: readonly { id: string }[], block?: RoutingBlock | null): string {
  const b = block !== undefined ? block : readRoutingBlock();
  const def = b?.defaultAgentId;
  if (def && agents.some((a) => a.id === def)) return def;
  return agents.find((a) => a.id === "ag-sales")?.id ?? agents[0]?.id ?? "ag-sales";
}

/**
 * Решение маршрутизации для входящего обращения. deps.block — инъекция блока в тестах
 * (по умолчанию блок читается из секретов текущего workspace-контекста).
 */
export function resolveRouting(
  input: RoutingInput,
  agents: readonly { id: string }[],
  deps: { block?: RoutingBlock | null } = {}
): RoutingDecision {
  const block = deps.block !== undefined ? deps.block : readRoutingBlock();
  for (const rule of block?.rules ?? []) {
    if (!agents.some((a) => a.id === rule.agentId)) continue; // сотрудник удалён — правило мертво
    if (ruleMatches(rule, input)) return { agentId: rule.agentId, ruleId: rule.id };
  }
  return { agentId: fallbackAgentId(agents, block), ruleId: null };
}
