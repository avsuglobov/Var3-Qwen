import fs from "node:fs";
import path from "node:path";
import type { AiUsage } from "@/lib/server/ai/provider";
import { emitEvent } from "@/lib/server/events/bus";
import { readUsageBlock, writeUsageBlock } from "@/lib/server/secrets";
import { usageSettingsView, type UsageSettingsView } from "@/lib/server/billing/settings";
import { getServerStore } from "@/lib/server/store";
import { DEFAULT_WORKSPACE_ID, currentWorkspaceId } from "@/lib/server/workspaces/context";
import { getWorkspace } from "@/lib/server/workspaces";

/**
 * Потребление воркспейса и лимиты тарифа (Волна 2, Шаг 8). Суточный учёт ведёт LLM-шлюз
 * (.data/ai-usage/<ws>.json, lib/server/ai/gateway.ts — readDayUsage/addUsage); здесь:
 *  — накопление за календарный месяц (.data/ai-usage/<ws>-month.json, по дням) — месяц
 *    сменился, счётчики обнуляются;
 *  — лимиты тарифа (PLAN_LIMITS: free/pro) против факта: запросы к LLM, токены, активные
 *    диалоги, лиды и AI-сотрудники;
 *  — пороги предупреждений: при достижении warnPercent (по умолчанию 80%) и 100% лимита —
 *    уведомление в колокольчик администратора воркспейса (usage.threshold) без дублей
 *    (дедуп в блоке usage секретов);
 *  — политика при 100%: handoff — диалог передаётся менеджеру (шлюз бросает rate_limit),
 *    pause — автоответы приостановлены (та же честная ошибка с другим текстом).
 * Лимиты тарифа — фиксированные значения тарифной сетки (допущение продукта); план берётся
 * из реестра workspace (WorkspaceInfo.plan), default-режим и неучтённый план — «free».
 */

export interface UsageTotals {
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface MonthUsage extends UsageTotals {
  /** Календарный месяц «YYYY-MM»; на новый месяц файл обнуляется. */
  month: string;
  byDay: Record<string, UsageTotals>;
}

const pad = (n: number): string => (n < 10 ? "0" + n : String(n));

export function todayKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function monthKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
}

function dataDir(): string {
  return path.join(process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data"), "ai-usage");
}

function wsKey(): string {
  return (currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID).replace(/[^A-Za-z0-9-]/g, "_").slice(0, 64);
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function writeJsonAtomic(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

const ZERO: UsageTotals = { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 };

/** Накопитель месяца: чужой месяц в файле — счётчики начинаются с нуля (смена календарного месяца). */
export function readMonthUsage(): MonthUsage {
  const raw = readJson<MonthUsage>(path.join(dataDir(), `${wsKey()}-month.json`));
  if (!raw || raw.month !== monthKey()) return { month: monthKey(), ...ZERO, byDay: {} };
  return raw;
}

/** Добавляет расход вызова LLM в накопитель месяца (вызывается шлюзом после каждого вызова). */
export function recordUsage(usage: AiUsage): void {
  const cur = readMonthUsage();
  const today = todayKey();
  const prevDay = cur.byDay[today] ?? ZERO;
  const day: UsageTotals = {
    requests: prevDay.requests + 1,
    promptTokens: prevDay.promptTokens + usage.promptTokens,
    completionTokens: prevDay.completionTokens + usage.completionTokens,
    totalTokens: prevDay.totalTokens + usage.totalTokens
  };
  writeJsonAtomic(path.join(dataDir(), `${wsKey()}-month.json`), {
    month: cur.month,
    requests: cur.requests + 1,
    promptTokens: cur.promptTokens + usage.promptTokens,
    completionTokens: cur.completionTokens + usage.completionTokens,
    totalTokens: cur.totalTokens + usage.totalTokens,
    byDay: { ...cur.byDay, [today]: day }
  } satisfies MonthUsage);
}

/** Расход ТЕКУЩИХ суток — из накопителя месяца (единый источник с дашбордом и порогами). */
export function readTodayUsage(): UsageTotals {
  return readMonthUsage().byDay[todayKey()] ?? ZERO;
}

/* ------------------------------------------------------------ лимиты тарифа */

export interface PlanLimits {
  /** Запросов к LLM в сутки. */
  llmRequestsPerDay: number;
  /** Токенов LLM в сутки (prompt + completion). */
  llmTokensPerDay: number;
  /** Активных диалогов (снимок CONVERSATIONS). */
  dialogs: number;
  /** Лидов в CRM (снимок LEADS). */
  leads: number;
  /** AI-сотрудников (снимок AGENTS). */
  agents: number;
}

/** Тарифная сетка (допущение продукта; план хранится в реестре workspace). */
export const PLAN_LIMITS = {
  free: { llmRequestsPerDay: 500, llmTokensPerDay: 500_000, dialogs: 1_000, leads: 5_000, agents: 10 },
  pro: { llmRequestsPerDay: 2_000, llmTokensPerDay: 2_000_000, dialogs: 10_000, leads: 50_000, agents: 50 }
} as const satisfies Record<string, PlanLimits>;

export type PlanId = keyof typeof PLAN_LIMITS;

/** План текущего workspace из реестра; default-режим или неизвестный план — «free». */
export async function planOf(): Promise<PlanId> {
  const ws = currentWorkspaceId();
  if (!ws || ws === DEFAULT_WORKSPACE_ID) return "free";
  const info = await getWorkspace(ws);
  return info && info.plan in PLAN_LIMITS ? (info.plan as PlanId) : "free";
}

export function limitsOf(plan: PlanId): PlanLimits {
  return PLAN_LIMITS[plan];
}

/* ------------------------------------------------------------ сводка для дашборда */

export interface UsageMetricView extends UsageTotals {
  /** Доля от лимита, % (округлённая вверх; лимит 0 → 0). */
  percent: number;
}

export interface UsageSummaryView {
  plan: PlanId;
  limits: PlanLimits;
  /** Сутки (запросы, токены) — из шлюза. */
  day: UsageMetricView;
  /** Календарный месяц (запросы, токены). */
  month: UsageMetricView;
  /** Активные сущности против лимитов тарифа. */
  counts: { dialogs: UsageMetricView; leads: UsageMetricView; agents: UsageMetricView };
  settings: UsageSettingsView;
  /** Достигнут ли 100% хотя бы одного суточного LLM-лимита. */
  limitReached: boolean;
}

const percentOf = (value: number, limit: number): number => (limit > 0 ? Math.min(1000, Math.ceil((value / limit) * 100)) : 0);

function metricOf(totals: UsageTotals, requestsLimit: number, tokensLimit: number): UsageMetricView {
  return { ...totals, percent: Math.max(percentOf(totals.requests, requestsLimit), percentOf(totals.totalTokens, tokensLimit)) };
}

/** Сводка потребления для «Настройки → Тариф и данные» (GET /api/billing/usage). */
export async function usageSummary(): Promise<UsageSummaryView> {
  const plan = await planOf();
  const limits = limitsOf(plan);
  const day = readTodayUsage();
  const month = readMonthUsage();
  const store = getServerStore().api;
  const [conversations, leads, agents, settings] = await Promise.all([
    store.conversations.list(),
    store.leads.list(),
    store.agents.list(),
    Promise.resolve(usageSettingsView())
  ]);
  const dayMetric = metricOf(day, limits.llmRequestsPerDay, limits.llmTokensPerDay);
  const monthMetric = metricOf(month, limits.llmRequestsPerDay, limits.llmTokensPerDay);
  return {
    plan,
    limits,
    day: dayMetric,
    month: monthMetric,
    counts: {
      dialogs: { requests: conversations.length, promptTokens: 0, completionTokens: 0, totalTokens: 0, percent: percentOf(conversations.length, limits.dialogs) },
      leads: { requests: leads.length, promptTokens: 0, completionTokens: 0, totalTokens: 0, percent: percentOf(leads.length, limits.leads) },
      agents: { requests: agents.length, promptTokens: 0, completionTokens: 0, totalTokens: 0, percent: percentOf(agents.length, limits.agents) }
    },
    settings,
    limitReached: dayMetric.percent >= 100
  };
}

/* ------------------------------------------------------------ пороги и политика */

export interface TariffState {
  /** 100% суточного лимита LLM достигнут (запросы или токены). */
  exceeded: boolean;
  policy: "handoff" | "pause";
  /** Чего именно достигли: человекочитаемая причина для честной ошибки шлюза. */
  reason: string;
}

/** Достигнут ли 100% суточного лимита тарифа и какая политика действует. */
export async function tariffEnforced(): Promise<TariffState> {
  const plan = await planOf();
  const limits = limitsOf(plan);
  const day = readTodayUsage();
  const policy = usageSettingsView().policy;
  if (day.requests >= limits.llmRequestsPerDay) {
    return { exceeded: true, policy, reason: `${day.requests} запросов из ${limits.llmRequestsPerDay} по тарифу «${plan}»` };
  }
  if (day.totalTokens >= limits.llmTokensPerDay) {
    return { exceeded: true, policy, reason: `${day.totalTokens} токенов из ${limits.llmTokensPerDay} по тарифу «${plan}»` };
  }
  return { exceeded: false, policy, reason: "" };
}

/**
 * Пороги потребления: при достижении warnPercent (дефолт 80%) и 100% любого суточного
 * LLM-лимита — событие usage.threshold (колокольчик админу). Дедуп: ключ
 * «YYYY-MM-DD:метрика:порок» в блоке usage секретов — повторный вызов в тот же день
 * по той же метрике и порогу уведомление не дублирует. Вызывается шлюзом после записи
 * расхода; никогда не роняет вызов LLM.
 */
export async function checkUsageThresholds(): Promise<void> {
  try {
    const limits = limitsOf(await planOf());
    const day = readTodayUsage();
    const block: import("@/lib/integrations/types").UsageBlock = readUsageBlock() ?? { warnPercent: 80, policy: "handoff" };
    const warn = block.warnPercent;
    const metrics: Array<{ id: string; value: number; limit: number; label: string }> = [
      { id: "requests", value: day.requests, limit: limits.llmRequestsPerDay, label: "запросов к LLM" },
      { id: "tokens", value: day.totalTokens, limit: limits.llmTokensPerDay, label: "токенов LLM" }
    ];
    const today = todayKey();
    const notified = { ...block.notified };
    let dirty = false;
    for (const m of metrics) {
      for (const threshold of [warn, 100]) {
        const key = `${today}:${m.id}:${threshold}`;
        if (notified[key]) continue;
        if (m.limit <= 0 || m.value < (m.limit * threshold) / 100) continue;
        notified[key] = Date.now();
        dirty = true;
        void emitEvent("usage.threshold", {
          text: `Потребление тарифа: ${m.value} ${m.label} из ${m.limit} (${threshold}% лимита)${threshold === 100 ? ` — политика: ${block.policy === "pause" ? "автоответы приостановлены" : "диалоги передаются менеджеру"}` : ""}`
        });
      }
    }
    if (dirty) writeUsageBlock({ ...block, notified, updatedAt: Date.now() });
  } catch (e) {
    console.warn(`[usage] проверка порогов не выполнена: ${e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка"}`);
  }
}

