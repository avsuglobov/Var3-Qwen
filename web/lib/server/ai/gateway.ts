import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ApiError } from "@/lib/api/types";
import type { AiBlock, AiProviderProfile } from "@/lib/integrations/types";
import { DEFAULT_WORKSPACE_ID, currentWorkspaceId, workspaceContext } from "@/lib/server/workspaces/context";
import { readAiBlock, readAiGatewayBlock } from "@/lib/server/secrets";
import { emitEvent } from "@/lib/server/events/bus";
import { forbidScriptedFallback } from "@/lib/server/ai/production-guard";
import {
  createAiProvider,
  completeWithProfile,
  estimateUsage,
  type AiMessage,
  type AiProvider,
  type AiUsage,
  type FetchImpl,
  type SdkFactory
} from "@/lib/server/ai/provider";
import { checkUsageThresholds, recordUsage, tariffEnforced } from "@/lib/server/billing/usage";
import { recordAiProviderUsage } from "@/lib/server/saas/ai-provider-usage-runtime";

/**
 * Универсальный LLM-шлюз воркспейса (Промпт 2.1, Этап 2 — Шаг 1/2): единая точка вызова
 * любой LLM поверх профилей провайдеров. Здесь живёт вся оркестрация, которой не было
 * в этапе 16:
 *  — защита ПДн: обезличивание телефонов РФ и email до отправки во внешний LLM и
 *    обратная подстановка в ответе (тумблер на профиле; авто: юрисдикция не ru/local → вкл);
 *  — квоты бюджета: учёт запросов и токенов в сутки на воркспейс (.data/ai-usage/<ws>.json),
 *    превышение — не 500, а перевод диалога «Требует человека» (handoff) + колокольчик;
 *  — трассировка: журнал каждого вызова с ротацией последних 200 записей на воркспейс
 *    (.data/ai-traces/<ws>.json) — провайдер, модель, fallback, токены, задержка, статус;
 *  — надёжность: таймаут (по умолчанию 30 с), до 2 повторов на временные ошибки
 *    429/502/503/504 и автоматический переход на резервный провайдер воркспейса.
 * Трассировка и квоты лежат ВНЕ снимка данных и экспорта (как secrets) — ПДн диалогов
 * в трейсах не хранится: только метаданные вызова.
 */

/* -------------------------------------------------- обезличивание ПДн */

export interface PiiScrubResult {
  text: string;
  /** Плейсхолдер → исходный фрагмент (для обратной подстановки в ответе ИИ). */
  map: Map<string, string>;
}

/** Телефоны РФ (+7/8, любые разделители: пробелы, скобки, дефисы). */
const RF_PHONE_RE = /(\+7|8)[\s\-()]*\d{3}[\s\-()]*\d{3}[\s\-]?\d{2}[\s\-]?\d{2}/g;
/** Международные телефоны в явном формате +<код>… (без «8»-локальных, их ловит RF-правило). */
const INTL_PHONE_RE = /\+\d{1,3}[\s\-]\d{2,3}[\s\-]?\d{3}[\s\-]?\d{2}[\s\-]?\d{2}/g;
/** Email. */
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/**
 * Обезличивает ПДн в тексте: телефоны РФ и email → [ТЕЛЕФОН_N] / [EMAIL_N].
 * Вызывается перед отправкой внешнему LLM, когда включено на профиле провайдера.
 */
export function scrubPii(text: string): PiiScrubResult {
  const map = new Map<string, string>();
  let phone = 0;
  let email = 0;
  const out = text
    .replace(INTL_PHONE_RE, (m) => {
      const ph = `[ТЕЛЕФОН_${++phone}]`;
      map.set(ph, m);
      return ph;
    })
    .replace(RF_PHONE_RE, (m) => {
      const ph = `[ТЕЛЕФОН_${++phone}]`;
      map.set(ph, m);
      return ph;
    })
    .replace(EMAIL_RE, (m) => {
      const ph = `[EMAIL_${++email}]`;
      map.set(ph, m);
      return ph;
    });
  return { text: out, map };
}

/** Обратная подстановка: плейсхолдеры [ТЕЛЕФОН_N] / [EMAIL_N] в ответе модели заменяются исходными значениями. */
export function restorePii(text: string, map: Map<string, string>): string {
  let out = text;
  for (const [ph, original] of map) {
    out = out.split(ph).join(original);
  }
  // Финальная страховка: нераспознанные плейсхолдеры остаются как есть — не ломаем текст.
  return out;
}

/** Обезличивание включено на профиле? Не задано — авто: ru/local выключено, cn/us-eu включено. */
export function piiScrubbingEnabled(profile: AiProviderProfile): boolean {
  return profile.piiScrubbing ?? (profile.jurisdiction !== "ru" && profile.jurisdiction !== "local");
}

/** Скраб всех текстовых сообщений одним набором плейсхолдеров (единая нумерация). */
function scrubMessages(messages: AiMessage[]): { messages: AiMessage[]; map: Map<string, string> } {
  const map = new Map<string, string>();
  const scrubbed = messages.map((m) => {
    if (typeof m.content === "string") {
      const r = scrubPii(m.content);
      for (const [k, v] of r.map) map.set(k, v);
      return { ...m, content: r.text };
    }
    return { ...m, content: m.content.map((p) => (p.type === "text" ? { ...p, text: scrubPii(p.text).text } : p)) };
  });
  return { messages: scrubbed, map };
}

/* -------------------------------------------------- хранилище квот и трейсов */

export interface AiDayUsage {
  /** Сутки (YYYY-MM-DD, локальное время сервера) — на новую дату счётчик сбрасывается. */
  date: string;
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AiTraceEntry {
  id: string;
  ts: number;
  agentId: string | null;
  conversationId: string | null;
  provider: string | null;
  model: string | null;
  fallback: boolean;
  sourceIds: string[];
  /** Волна 1 (Шаг 4): в ответе использовался веб-поиск (untrusted_search_results, sourceIds web:<n>). */
  webSearch: boolean;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  status: "success" | "error" | "quota_exceeded";
  error?: string;
}

const TRACE_LIMIT = 200;

/** today() в формате YYYY-MM-DD (локальное время сервера). */
function today(): string {
  const d = new Date();
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Идентификатор воркспейса для файлов квот/трейсов + безопасное имя файла. */
function wsKey(): string {
  const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
  return ws.replace(/[^A-Za-z0-9-]/g, "_").slice(0, 64);
}

function dataDir(name: string): string {
  return path.join(process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data"), name);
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

/** Расход ИИ воркспейса за ТЕКУЩИЕ сутки (чужая дата в файле — счётчик считается нулевым). */
export function readDayUsage(): AiDayUsage {
  const raw = readJson<AiDayUsage>(path.join(dataDir("ai-usage"), `${wsKey()}.json`));
  if (!raw || raw.date !== today()) return { date: today(), requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  return raw;
}

function addUsage(usage: AiUsage): void {
  const cur = readDayUsage();
  writeJsonAtomic(path.join(dataDir("ai-usage"), `${wsKey()}.json`), {
    date: cur.date,
    requests: cur.requests + 1,
    promptTokens: cur.promptTokens + usage.promptTokens,
    completionTokens: cur.completionTokens + usage.completionTokens,
    totalTokens: cur.totalTokens + usage.totalTokens
  });
  // Волна 2 (Шаг 8): тот же расход уходит в накопитель календарного месяца и в проверку
  // порогов тарифа (80%/100% → колокольчик админа без дублей). Никогда не роняет вызов.
  try {
    recordUsage(usage);
    void checkUsageThresholds();
  } catch (e) {
    console.warn(`[gateway] учёт потребления тарифа не записан: ${e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка"}`);
  }
}

/** Журнал трассировки воркспейса (новые сверху, не более TRACE_LIMIT записей). */
export function readTraces(): AiTraceEntry[] {
  return readJson<AiTraceEntry[]>(path.join(dataDir("ai-traces"), `${wsKey()}.json`)) ?? [];
}

function appendTrace(entry: AiTraceEntry): void {
  const list = readTraces();
  list.unshift(entry);
  writeJsonAtomic(path.join(dataDir("ai-traces"), `${wsKey()}.json`), list.slice(0, TRACE_LIMIT));
}

/* -------------------------------------------------- Vision (Волна 3, Шаг 12) */

/** Сообщения содержат изображения (части image_url)? */
export function hasImages(messages: AiMessage[]): boolean {
  return messages.some((m) => typeof m.content !== "string" && m.content.some((p) => p.type === "image_url"));
}

/** Убирает image_url-части из сообщений (профиль без Vision): остаются только тексты. */
export function stripImageParts(messages: AiMessage[]): AiMessage[] {
  return messages.map((m) =>
    typeof m.content === "string"
      ? m
      : { ...m, content: m.content.filter((p) => p.type === "text") as Array<{ type: "text"; text: string }> }
  );
}

/* -------------------------------------------------- оркестрация вызова */

export interface GatewayCallContext {
  /** Stable id for tenant-scoped usage idempotency across provider fallback handling. */
  operationId?: string;
  /** Для трейса: сотрудник, диалог, использованные тезисы базы знаний. */
  agentId?: string | null;
  conversationId?: string | null;
  sourceIds?: string[];
  /** Волна 1 (Шаг 4): в промпт включены результаты веб-поиска (<untrusted_search_results>). */
  usedWebSearch?: boolean;
  /** SaaS assistant task routing; provider must resolve to a configured Tenant gateway profile. */
  preferredProviderId?: string;
  preferredModel?: string;
  /** Legacy-инъекция юнит-тестов (этап 16): фабрика провайдера вместо профилей шлюза. */
  providerFactory?: (config: AiBlock) => AiProvider;
  /** Инъекции сети для тестов. */
  fetchImpl?: FetchImpl;
  sdkFactory?: SdkFactory;
}

export interface GatewayCallResult {
  text: string;
  /** Имя профиля/адаптера — попадает в пометку ответа в интерфейсе. */
  provider: string | null;
  model: string | null;
  /** Ответ получен от резервного провайдера (основной упал). */
  fallbackUsed: boolean;
  usage: AiUsage;
  latencyMs: number;
  note: string;
  /** Волна 3 (Шаг 12): изображения из вложений пропущены — активная модель без Vision. */
  imagesDropped?: boolean;
}

export type GatewayStatus = AiTraceEntry["status"];

/** Временная ли ошибка (стоит повторить/перейти на резерв): 429/5xx, таймаут, сеть, мусорный ответ. */
function isRetryable(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true; // неизвестное исключение — считаем временным
  const m = e.message;
  if (e.code === "validation") return false; // неверная конфигурация профиля — повтор бесполезен
  return /HTTP 429|HTTP 50[234]|временная|таймаут|недоступен|пустой ответ|не в формате JSON/.test(m);
}

function traceId(): string {
  return `tr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

async function persistTenantProviderUsage(
  ctx: GatewayCallContext,
  provider: string,
  model: string | null,
  usage: AiUsage,
  fallbackUsed: boolean,
  outcome: "confirmed" | "unknown" = "confirmed"
): Promise<void> {
  try {
    await recordAiProviderUsage({
      operationId: ctx.operationId!,
      category: "llm",
      provider,
      model,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
      fallbackUsed,
      outcome
    });
  } catch (error) {
    // The provider has already completed. Do not turn a successful response into a retryable
    // provider failure; emit a server-side signal so persistence failures are observable.
    console.error("[gateway] tenant AI usage persistence failed", error);
    if (workspaceContext()?.actorType === "public_widget_anonymous") {
      throw new ApiError("unavailable", "Tenant AI usage could not be durably recorded");
    }
  }
}

function recordTrace(status: GatewayStatus, ctx: GatewayCallContext, patch: Partial<AiTraceEntry> & { latencyMs: number }): void {
  appendTrace({
    id: traceId(),
    ts: Date.now(),
    agentId: ctx.agentId ?? null,
    conversationId: ctx.conversationId ?? null,
    provider: null,
    model: null,
    fallback: false,
    sourceIds: ctx.sourceIds ?? [],
    webSearch: ctx.usedWebSearch === true,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    status,
    ...patch
  });
}

/**
 * Ответ через шлюз: квоты → основной провайдер (до 3 попыток на временные ошибки) →
 * резервный (до 2 попыток) → успех: обезличенное возвращается, расход пишется, вызов
 * трассируется. Ошибки честные (ApiError); превышение квоты — перевод диалога «Требует
 * человека» (handoff): колокольчик менеджеру + статус quota_exceeded в трейсе.
 */
export async function runGateway(messages: AiMessage[], ctx: GatewayCallContext = {}): Promise<GatewayCallResult> {
  const requestedOperationId = ctx.operationId?.trim();
  if (requestedOperationId && requestedOperationId.length > 160) {
    throw new ApiError("validation", "AI operation id exceeds the supported length");
  }
  ctx = { ...ctx, operationId: requestedOperationId || randomUUID() };
  const started = Date.now();
  const gw = readAiGatewayBlock();

  /* --- Волна 2 (Шаг 8): лимиты тарифа воркспейса — до любой ветки вызова провайдера.
         100% суточного лимита тарифа: политика handoff — диалог «Требует человека»
         (rate_limit, как и лимиты шлюза), pause — автоответы приостановлены (тот же
         честный 429 с другим текстом). Тестовая инъекция providerFactory тариф не
         проходит: юнит-тесты работают без накопителей тарифа. --- */
  if (!ctx.providerFactory) {
    const tariff = await tariffEnforced();
    if (tariff.exceeded) {
      recordTrace("quota_exceeded", ctx, { latencyMs: Date.now() - started, error: `лимит тарифа: ${tariff.reason}` });
      void emitEvent("ai.handoff.required", {
        text: `Суточный лимит тарифа исчерпан (${tariff.reason}). ${tariff.policy === "pause" ? "Автоответы приостановлены — отвечайте клиентам вручную." : "Диалоги переданы менеджеру — отвечайте вручную."}`,
        payload: { conversationId: ctx.conversationId ?? undefined, agentId: ctx.agentId ?? undefined, source: "tariff" }
      });
      throw new ApiError(
        "rate_limit",
        tariff.policy === "pause"
          ? `Автоответы приостановлены: суточный лимит тарифа исчерпан (${tariff.reason}). Увеличьте лимит в «Настройки → Тариф и данные» или ответьте клиенту вручную.`
          : `Суточный лимит тарифа исчерпан (${tariff.reason}) — диалог передан менеджеру. Ответьте клиенту вручную или увеличьте лимит в «Настройки → Тариф и данные».`
      );
    }
  }

  /* --- Legacy-путь (этап 16): инъекция фабрики в тестах или одиночный блок ai. --- */
  // Волна 3 (Шаг 12): у legacy-блока ai флага Vision нет — изображения честно пропускаются
  // с пометкой (текст вопроса сохраняется, ответ не выдумывается).
  const legacyImages = hasImages(messages);
  const effectiveMessages = legacyImages ? stripImageParts(messages) : messages;
  if ((ctx.preferredProviderId || ctx.preferredModel) && (!gw || gw.providers.length === 0)) {
    throw new ApiError("unavailable","SaaS assistant model selection requires a configured Tenant AI gateway profile");
  }
  if (ctx.providerFactory || !gw || gw.providers.length === 0) {
    const legacy: AiBlock | null = readAiBlock();
    if (ctx.providerFactory && legacy) {
      const provider = ctx.providerFactory(legacy);
      const text = await provider.complete(effectiveMessages).catch(async (e) => {
        recordTrace("error", ctx, { latencyMs: Date.now() - started, provider: provider.name, model: provider.model, error: e instanceof Error ? e.message : "ошибка провайдера" });
        if (isRetryable(e)) {
          await persistTenantProviderUsage(ctx, provider.name, provider.model, { promptTokens: 0, completionTokens: 0, totalTokens: 0 }, false, "unknown");
        }
        // Честность этапа 16: не-ApiError провайдера оборачивается в понятную unavailable.
        if (e instanceof ApiError) throw e;
        throw new ApiError("unavailable", "Провайдер LLM недоступен — попробуйте позже или проверьте блок ai в secrets.json");
      });
      const usage = estimateUsage(messages.map((m) => (typeof m.content === "string" ? m.content : "")).join(" ").length, text.length);
      addUsage(usage);
      await persistTenantProviderUsage(ctx, provider.name, provider.model, usage, false);
      recordTrace("success", ctx, { latencyMs: Date.now() - started, provider: provider.name, model: provider.model, ...usage });
      return { text, provider: provider.name, model: provider.model, fallbackUsed: false, usage, latencyMs: Date.now() - started, ...(legacyImages ? { imagesDropped: true } : {}), note: `${provider.model ? `модель: ${provider.model}` : "ответ LLM"}${legacyImages ? " · изображения пропущены (модель без Vision)" : ""}` };
    }
    if (!legacy) {
      recordTrace("error", ctx, { latencyMs: Date.now() - started, error: "LLM-провайдер не настроен" });
      // Промпт 2.2: в продакшене никакой scripted-заглушки — честная 503 ai_not_configured
      // + handoff «Требует человека» (колокольчик менеджеру). В dev/демо — прежнее сообщение.
      forbidScriptedFallback("генерация ответа AI-сотрудника", { agentId: ctx.agentId ?? null, conversationId: ctx.conversationId ?? null });
      throw new ApiError("unavailable", "Ответы ИИ в разработке — подключите LLM-провайдера (Настройки → API, блок ai в secrets.json)");
    }
    const provider = createAiProvider(legacy, { fetchImpl: ctx.fetchImpl, sdkFactory: ctx.sdkFactory });
    const text = await provider.complete(effectiveMessages).catch(async (e) => {
      recordTrace("error", ctx, { latencyMs: Date.now() - started, provider: provider.name, model: provider.model, error: e instanceof Error ? e.message : "ошибка провайдера" });
      if (isRetryable(e)) {
        await persistTenantProviderUsage(ctx, provider.name, provider.model, { promptTokens: 0, completionTokens: 0, totalTokens: 0 }, false, "unknown");
      }
      if (e instanceof ApiError) throw e;
      throw new ApiError("unavailable", "Провайдер LLM недоступен — попробуйте позже или проверьте блок ai в secrets.json");
    });
    const usage = estimateUsage(messages.map((m) => (typeof m.content === "string" ? m.content : "")).join(" ").length, text.length);
    addUsage(usage);
    await persistTenantProviderUsage(ctx, provider.name, provider.model, usage, false);
    recordTrace("success", ctx, { latencyMs: Date.now() - started, provider: provider.name, model: provider.model, ...usage });
    return { text, provider: provider.name, model: provider.model, fallbackUsed: false, usage, latencyMs: Date.now() - started, ...(legacyImages ? { imagesDropped: true } : {}), note: `${provider.model ? `модель: ${provider.model}` : "ответ LLM"}${legacyImages ? " · изображения пропущены (модель без Vision)" : ""}` };
  }

  /* --- Шлюз воркспейса: профили, квоты, fallback. --- */
  const usageToday = readDayUsage();
  if (usageToday.requests >= gw.maxRequestsPerDay || usageToday.totalTokens >= gw.maxTokensPerDay) {
    recordTrace("quota_exceeded", ctx, { latencyMs: Date.now() - started, error: `лимит: ${usageToday.requests}/${gw.maxRequestsPerDay} запросов, ${usageToday.totalTokens}/${gw.maxTokensPerDay} токенов` });
    void emitEvent("ai.handoff.required", {
      text: `Диалог требует человека: суточный лимит ИИ исчерпан (${usageToday.requests} запросов / ${usageToday.totalTokens} токенов из ${gw.maxRequestsPerDay} / ${gw.maxTokensPerDay}). Ответьте клиенту вручную.`,
      payload: { conversationId: ctx.conversationId ?? undefined, agentId: ctx.agentId ?? undefined }
    });
    throw new ApiError("rate_limit", "Суточный лимит ИИ исчерпан — диалог передан менеджеру («Требует человека»). Ответьте клиенту вручную или увеличьте лимит в настройках провайдера.");
  }

  const requestedPrimary = ctx.preferredProviderId
    ? gw.providers.find((p) => p.id === ctx.preferredProviderId || p.name === ctx.preferredProviderId)
    : undefined;
  if (ctx.preferredProviderId && !requestedPrimary) {
    throw new ApiError("unavailable","Assistant-selected provider is not configured in the Tenant AI gateway");
  }
  const basePrimary = requestedPrimary ?? gw.providers.find((p) => p.id === gw.primaryId) ?? gw.providers[0]!;
  const primary = ctx.preferredModel ? { ...basePrimary, model: ctx.preferredModel } : basePrimary;
  const fallback = gw.fallbackId ? gw.providers.find((p) => p.id === gw.fallbackId) : undefined;

  // План попыток: основной — 1 + до 2 повторов на временные ошибки; резервный — 1 + 1 повтор.
  const plan: Array<{ profile: AiProviderProfile; maxAttempts: number; isFallback: boolean }> = [
    { profile: primary, maxAttempts: 3, isFallback: false },
    ...(fallback && fallback.id !== primary.id ? [{ profile: fallback, maxAttempts: 2, isFallback: true }] : [])
  ];

  let lastError: unknown = null;
  for (const step of plan) {
    for (let attempt = 1; attempt <= step.maxAttempts; attempt++) {
      const attemptStarted = Date.now();
      // Волна 3 (Шаг 12): профиль без тумблера Vision — изображения из вложений не отправляются;
      // шлюз честно помечает «изображения пропущены», текст вопроса сохраняется.
      const images = hasImages(messages);
      const callMessages = images && step.profile.visionSupport !== true ? stripImageParts(messages) : messages;
      const scrub = piiScrubbingEnabled(step.profile) ? scrubMessages(callMessages) : { messages: callMessages, map: new Map<string, string>() };
      try {
        const r = await completeWithProfile(scrub.messages, step.profile, { fetchImpl: ctx.fetchImpl, sdkFactory: ctx.sdkFactory }, gw.timeoutMs);
        const text = scrub.map.size ? restorePii(r.text, scrub.map) : r.text;
        const usage = r.usage ?? estimateUsage(messages.map((m) => (typeof m.content === "string" ? m.content : "")).join(" ").length, r.text.length);
        addUsage(usage);
        await persistTenantProviderUsage(ctx, step.profile.name, step.profile.model ?? null, usage, step.isFallback);
        recordTrace("success", ctx, { latencyMs: Date.now() - attemptStarted, provider: step.profile.name, model: step.profile.model ?? null, fallback: step.isFallback, ...usage });
        const visionNote = images && step.profile.visionSupport !== true ? " · изображения пропущены (модель без Vision)" : "";
        return {
          text,
          provider: step.profile.name,
          model: step.profile.model ?? null,
          fallbackUsed: step.isFallback,
          usage,
          latencyMs: Date.now() - started,
          ...(images && step.profile.visionSupport !== true ? { imagesDropped: true } : {}),
          note: `модель: ${step.profile.model ?? "дефолт профиля"}${step.isFallback ? " · резервный провайдер" : ""}${visionNote}`
        };
      } catch (e) {
        lastError = e;
        recordTrace("error", ctx, { latencyMs: Date.now() - attemptStarted, provider: step.profile.name, model: step.profile.model ?? null, fallback: step.isFallback, error: e instanceof Error ? e.message : "ошибка провайдера" });
        if (attempt < step.maxAttempts && isRetryable(e)) {
          // Экспоненциальная пауза перед повтором: 300 мс, затем 900 мс (сетевые сбои короткие).
          await new Promise((r) => setTimeout(r, 300 * Math.pow(3, attempt - 1)));
          continue;
        }
        if (isRetryable(e)) {
          // A timeout/network failure may have been accepted by the provider. Keep an
          // explicit unknown outcome; a later fallback success is a separate provider record.
          await persistTenantProviderUsage(
            ctx, step.profile.name, step.profile.model ?? null,
            { promptTokens: 0, completionTokens: 0, totalTokens: 0 }, step.isFallback, "unknown"
          );
        }
        break; // не временная или попытки исчерпаны — следующий провайдер плана
      }
    }
  }
  throw lastError instanceof ApiError
    ? lastError
    : new ApiError("unavailable", "Провайдеры LLM недоступны — проверьте конфигурацию шлюза в «Интеграциях»");
}
