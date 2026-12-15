import { ApiError } from "@/lib/api/types";
import type { AiBlock, AiProviderProfile } from "@/lib/integrations/types";

/**
 * Этап 16: серверные провайдеры LLM за единым интерфейсом. Вызовы выполняются только из
 * серверных маршрутов /api/ai/* — ключ из блока ai файла .data/secrets.json в браузер не
 * попадает (только маска maskSecret()). Два адаптера: "zai" — SDK z-ai-web-dev-sdk
 * (sdkFactory инъектируется в тестах — сети и затрат нет), "openai" — любая
 * OpenAI-совместимая точка /chat/completions через инъекцию fetchImpl (в тестах заглушка).
 * Ошибки честные: ApiError("unavailable") с понятной причиной, ответ не выдумывается.
 */

/** Часть мультимодального контента (этап 30): текст или изображение в data-URL (vision). */
export type AiContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface AiMessage {
  role: "system" | "user" | "assistant";
  /** Строка — как в этапе 16; массив частей — изображения для vision-моделей (этап 30). */
  content: string | AiContentPart[];
}

export interface AiProvider {
  /** Человекочитаемое имя адаптера — попадает в пометку ответа в интерфейсе. */
  readonly name: string;
  /** Модель для пометки; null — используется дефолт провайдера. */
  readonly model: string | null;
  complete(messages: AiMessage[]): Promise<string>;
  /** STT (этап 30): аудио в base64 → текст. Не у всех провайдеров — честный unavailable. */
  transcribe?(fileBase64: string): Promise<string>;
}

/** Минимальный контракт SDK z-ai-web-dev-sdk: default.create() → клиент chat.completions и audio.asr. */
export interface ZaiSdk {
  chat: {
    completions: {
      create(args: {
        messages: AiMessage[];
        model?: string;
        thinking?: { type: string };
      }): Promise<{ choices?: Array<{ message?: { content?: string | null } | null } | null> }>;
    };
  };
  /** STT (этап 30): аудио в base64 → текст. */
  audio?: {
    asr?: {
      create(args: { file_base64: string }): Promise<{ text?: string | null }>;
    };
  };
}

/** Фабрика SDK-клиента; в unit-тестах подставляется заглушка без сети. */
export type SdkFactory = () => Promise<ZaiSdk>;
export type FetchImpl = typeof fetch;

/** Дефолтная фабрика: динамический импорт SDK на сервере (backend-only, этап 16). */
async function defaultSdkFactory(): Promise<ZaiSdk> {
  const mod = (await import("z-ai-web-dev-sdk")) as unknown as {
    default?: { create: () => Promise<ZaiSdk> };
    create?: () => Promise<ZaiSdk>;
  };
  const factory = mod.default ?? mod;
  if (!factory || typeof factory.create !== "function") {
    throw new ApiError("unavailable", "SDK z-ai-web-dev-sdk недоступен в этом окружении");
  }
  return factory.create();
}

/** Текст первого выбора из ответа провайдера; пустой или отсутствующий — null. */
function pickChoiceText(parsed: unknown): string | null {
  const choices = (parsed as { choices?: Array<{ message?: { content?: string | null } | null }> })?.choices;
  const content = choices?.[0]?.message?.content;
  return typeof content === "string" && content.trim() ? content.trim() : null;
}

/** OpenAI-совместимый адаптер: POST {baseUrl}/chat/completions, Bearer-ключ, model при заданном. */
async function completeOpenAI(messages: AiMessage[], config: AiBlock, fetchImpl: FetchImpl): Promise<string> {
  const base = (config.baseUrl ?? "").replace(/\/+$/, "");
  if (!base) throw new ApiError("validation", "Не задан baseUrl OpenAI-совместимого провайдера (блок ai в secrets.json)");
  if (!config.apiKey) throw new ApiError("validation", "Не задан apiKey OpenAI-совместимого провайдера (блок ai в secrets.json)");
  let res: Response;
  try {
    res = await fetchImpl(`${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({ ...(config.model ? { model: config.model } : {}), messages })
    });
  } catch {
    throw new ApiError("unavailable", "Провайдер LLM недоступен (сетевая ошибка)");
  }
  if (!res.ok) throw new ApiError("unavailable", `Провайдер LLM ответил ошибкой HTTP ${res.status}`);
  let parsed: unknown;
  try {
    parsed = await res.json();
  } catch {
    throw new ApiError("unavailable", "Провайдер LLM вернул ответ не в формате JSON");
  }
  const text = pickChoiceText(parsed);
  if (!text) throw new ApiError("unavailable", "Провайдер LLM вернул пустой ответ");
  return text;
}

/** Фабрика провайдера по блоку ai из secrets.json (этап 16). */
export function createAiProvider(config: AiBlock, deps: { fetchImpl?: FetchImpl; sdkFactory?: SdkFactory } = {}): AiProvider {  if (config.provider === "openai") {
    const fetchImpl = deps.fetchImpl ?? fetch;
    return {
      name: "openai",
      model: config.model ?? null,
      complete: (messages) => completeOpenAI(messages, config, fetchImpl)
      // transcribe у openai-адаптера нет: аудио-эндпоинт OpenAI-совместимых провайдеров
      // не входит в контракт этапа 16 (baseUrl/chat/completions) — интерфейс честно
      // сообщает о недоступности распознавания речи
    };
  }
  const sdkFactory = deps.sdkFactory ?? defaultSdkFactory;
  return {
    name: "zai",
    model: config.model ?? null,
    complete: async (messages) => {
      let sdk: ZaiSdk;
      try {
        sdk = await sdkFactory();
      } catch (e) {
        if (e instanceof ApiError) throw e;
        throw new ApiError("unavailable", "Не удалось инициализировать SDK z-ai-web-dev-sdk");
      }
      let completion: Awaited<ReturnType<ZaiSdk["chat"]["completions"]["create"]>>;
      try {
        completion = await sdk.chat.completions.create({
          messages,
          ...(config.model ? { model: config.model } : {}),
          thinking: { type: "disabled" }
        });
      } catch {
        throw new ApiError("unavailable", "Провайдер LLM недоступен (ошибка вызова z-ai-web-dev-sdk)");
      }
      const text = pickChoiceText(completion);
      if (!text) throw new ApiError("unavailable", "Провайдер LLM вернул пустой ответ");
      return text;
    },
    transcribe: async (fileBase64) => {
      let sdk: ZaiSdk;
      try {
        sdk = await sdkFactory();
      } catch (e) {
        if (e instanceof ApiError) throw e;
        throw new ApiError("unavailable", "Не удалось инициализировать SDK z-ai-web-dev-sdk");
      }
      if (!sdk.audio?.asr || typeof sdk.audio.asr.create !== "function") {
        throw new ApiError("unavailable", "SDK не поддерживает распознавание речи (audio.asr)");
      }
      let result: { text?: string | null };
      try {
        result = await sdk.audio.asr.create({ file_base64: fileBase64 });
      } catch {
        throw new ApiError("unavailable", "Распознавание речи недоступно (ошибка вызова z-ai-web-dev-sdk)");
      }
      const text = typeof result.text === "string" && result.text.trim() ? result.text.trim() : null;
      if (!text) throw new ApiError("unavailable", "Распознавание речи вернуло пустой результат");
      return text;
    }
  };
}

/* -------------------------------------------------- Промпт 2.1: мульти-провайдерность
   Универсальный шлюз: произвольные провайдеры по API-ключу (РФ, Китай, США/Европа,
   локальные модели) через три протокола + legacy "zai". Каждый вызов возвращает
   потраченные токены (когда провайдер их отдаёт) и ограничен таймаутом (AbortController). */

/** Учёт токенов одного вызова (Промпт 2.1); null — провайдер не сообщил расход. */
export interface AiUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

/** Результат вызова провайдера: текст + расход токенов. */
export interface AiCompletionResult {
  text: string;
  usage: AiUsage | null;
}

/** Оценка расхода токенов по объёму текста, когда провайдер не вернул usage (~3 знака на токен). */
export function estimateUsage(promptChars: number, completionChars: number): AiUsage {
  const promptTokens = Math.ceil(promptChars / 3);
  const completionTokens = Math.ceil(completionChars / 3);
  return { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens };
}

/** Тексты всех строк-частей сообщения (для оценки prompt-токенов и обезличивания). */
export function messageTexts(messages: AiMessage[]): string[] {
  return messages.map((m) =>
    typeof m.content === "string" ? m.content : m.content.map((p) => (p.type === "text" ? p.text : "")).join(" ")
  );
}

/** fetch с таймаутом (AbortController) и честной ошибкой при превышении. */
async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number, fetchImpl: FetchImpl): Promise<Response> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), Math.max(1000, timeoutMs));
  try {
    return await fetchImpl(url, { ...init, signal: ac.signal });
  } catch (e) {
    const aborted = e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError");
    throw new ApiError(aborted ? "unavailable" : "unavailable", aborted ? `Провайдер LLM не ответил за ${Math.round(timeoutMs / 1000)} с (таймаут)` : "Провайдер LLM недоступен (сетевая ошибка)");
  } finally {
    clearTimeout(timer);
  }
}

function httpError(status: number): ApiError {
  const retryable = status === 429 || status === 502 || status === 503 || status === 504;
  return new ApiError(retryable ? "unavailable" : "unavailable", `Провайдер LLM ответил ошибкой HTTP ${status}${retryable ? " (временная)" : ""}`);
}

function parseJsonBody(res: Response): Promise<unknown> {
  return res.json().catch(() => {
    throw new ApiError("unavailable", "Провайдер LLM вернул ответ не в формате JSON");
  });
}

/** OpenAI-совместимый вызов по профилю: POST {baseUrl}/chat/completions + расход токенов. */
export async function completeOpenAICompatible(messages: AiMessage[], profile: AiProviderProfile, fetchImpl: FetchImpl, timeoutMs: number): Promise<AiCompletionResult> {
  const base = (profile.baseUrl ?? "").replace(/\/+$/, "");
  if (!base) throw new ApiError("validation", `«${profile.name}»: не задан baseUrl OpenAI-совместимого провайдера`);
  if (!profile.apiKey) throw new ApiError("validation", `«${profile.name}»: не задан API-ключ`);
  const res = await fetchWithTimeout(
    `${base}/chat/completions`,
    {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${profile.apiKey}` },
      body: JSON.stringify({ ...(profile.model ? { model: profile.model } : {}), messages })
    },
    timeoutMs,
    fetchImpl
  );
  if (!res.ok) throw httpError(res.status);
  const parsed = (await parseJsonBody(res)) as {
    choices?: Array<{ message?: { content?: string | null } | null } | null>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
  const text = pickChoiceText(parsed);
  if (!text) throw new ApiError("unavailable", "Провайдер LLM вернул пустой ответ");
  const u = parsed.usage;
  const usage = u && typeof u.total_tokens === "number" ? { promptTokens: u.prompt_tokens ?? 0, completionTokens: u.completion_tokens ?? 0, totalTokens: u.total_tokens } : estimateUsage(messageTexts(messages).join(" ").length, text.length);
  return { text, usage };
}

/** Anthropic Messages API: POST {baseUrl}/v1/messages, заголовок x-api-key + anthropic-version. */
export async function completeAnthropic(messages: AiMessage[], profile: AiProviderProfile, fetchImpl: FetchImpl, timeoutMs: number): Promise<AiCompletionResult> {
  const base = (profile.baseUrl ?? "").replace(/\/+$/, "");
  if (!base) throw new ApiError("validation", `«${profile.name}»: не задан baseUrl Anthropic-совместимого провайдера`);
  if (!profile.apiKey) throw new ApiError("validation", `«${profile.name}»: не задан API-ключ`);
  const system = messages.filter((m) => m.role === "system").map((m) => (typeof m.content === "string" ? m.content : "")).join("\n");
  const chat = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: typeof m.content === "string" ? m.content : m.content.map((p) => (p.type === "text" ? p.text : "")).join(" ") }));
  const res = await fetchWithTimeout(
    `${base}/v1/messages`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": profile.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        ...(profile.model ? { model: profile.model } : {}),
        max_tokens: 4000,
        ...(system ? { system } : {}),
        messages: chat
      })
    },
    timeoutMs,
    fetchImpl
  );
  if (!res.ok) throw httpError(res.status);
  const parsed = (await parseJsonBody(res)) as {
    content?: Array<{ type?: string; text?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const text = (parsed.content ?? []).filter((c) => c.type === "text" && typeof c.text === "string" && c.text.trim()).map((c) => c.text!.trim()).join("\n") || null;
  if (!text) throw new ApiError("unavailable", "Провайдер LLM вернул пустой ответ");
  const u = parsed.usage;
  const usage = u && typeof u.input_tokens === "number" ? { promptTokens: u.input_tokens, completionTokens: u.output_tokens ?? 0, totalTokens: (u.input_tokens ?? 0) + (u.output_tokens ?? 0) } : estimateUsage(messageTexts(messages).join(" ").length, text.length);
  return { text, usage };
}

/** YandexGPT Foundation Models: POST {baseUrl}/completion (или /v1/completion), Api-Key + x-folder-id. */
export async function completeYandexGpt(messages: AiMessage[], profile: AiProviderProfile, fetchImpl: FetchImpl, timeoutMs: number): Promise<AiCompletionResult> {
  const base = (profile.baseUrl ?? "").replace(/\/+$/, "");
  if (!base) throw new ApiError("validation", `«${profile.name}»: не задан baseUrl YandexGPT (например https://llm.api.cloud.yandex.net)`);
  if (!profile.apiKey) throw new ApiError("validation", `«${profile.name}»: не задан API-ключ YandexGPT (Api-Key)`);
  const modelUri = profile.model?.includes("://")
    ? profile.model
    : `gpt://${profile.yandexFolderId ?? "не задан"}/${profile.model ?? "yandexgpt"}`;
  // YandexGPT принимает только пары user/assistant; system-сообщения объединяются в первую реплику пользователя.
  const system = messages.filter((m) => m.role === "system").map((m) => (typeof m.content === "string" ? m.content : "")).join("\n");
  const rest = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", text: typeof m.content === "string" ? m.content : m.content.map((p) => (p.type === "text" ? p.text : "")).join(" ") }));
  const yandexMessages = system && rest[0]?.role === "user" ? [{ role: "user", text: `${system}\n\n${rest[0].text}` }, ...rest.slice(1)] : rest;
  const url = /\/(v1|completion)/.test(base) ? `${base}/completion` : `${base}/foundationModels/v1/completion`;
  const res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Api-Key ${profile.apiKey}`, ...(profile.yandexFolderId ? { "x-folder-id": profile.yandexFolderId } : {}) },
      body: JSON.stringify({ modelUri, completionOptions: { stream: false, temperature: 0.4, maxTokens: 4000 }, messages: yandexMessages })
    },
    timeoutMs,
    fetchImpl
  );
  if (!res.ok) throw httpError(res.status);
  const parsed = (await parseJsonBody(res)) as {
    result?: { alternatives?: Array<{ message?: { text?: string | null } }>; usage?: { inputTextTokens?: number; completionTokens?: number; totalTokens?: number } };
  };
  const alt = parsed.result?.alternatives?.[0]?.message?.text;
  const text = typeof alt === "string" && alt.trim() ? alt.trim() : null;
  if (!text) throw new ApiError("unavailable", "Провайдер LLM вернул пустой ответ");
  const u = parsed.result?.usage;
  const usage = u && typeof u.totalTokens === "number" ? { promptTokens: u.inputTextTokens ?? 0, completionTokens: u.completionTokens ?? 0, totalTokens: u.totalTokens } : estimateUsage(messageTexts(messages).join(" ").length, text.length);
  return { text, usage };
}

/**
 * Один вызов провайдера по профилю шлюза (без ретраев и fallback — оркестрация в gateway.ts).
 * Протокол "zai" — SDK z-ai-web-dev-sdk как в этапе 16.
 */
export async function completeWithProfile(messages: AiMessage[], profile: AiProviderProfile, deps: { fetchImpl?: FetchImpl; sdkFactory?: SdkFactory } = {}, timeoutMs = 30_000): Promise<AiCompletionResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  if (profile.protocol === "anthropic") return completeAnthropic(messages, profile, fetchImpl, timeoutMs);
  if (profile.protocol === "yandex-gpt") return completeYandexGpt(messages, profile, fetchImpl, timeoutMs);
  if (profile.protocol === "openai-compatible") return completeOpenAICompatible(messages, profile, fetchImpl, timeoutMs);
  // "zai": SDK-клиент без baseUrl (legacy-режим этапа 16)
  const sdkFactory = deps.sdkFactory ?? defaultSdkFactory;
  let sdk: ZaiSdk;
  try {
    sdk = await sdkFactory();
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError("unavailable", "Не удалось инициализировать SDK z-ai-web-dev-sdk");
  }
  let completion: Awaited<ReturnType<ZaiSdk["chat"]["completions"]["create"]>>;
  try {
    completion = await sdk.chat.completions.create({ messages, ...(profile.model ? { model: profile.model } : {}), thinking: { type: "disabled" } });
  } catch {
    throw new ApiError("unavailable", "Провайдер LLM недоступен (ошибка вызова z-ai-web-dev-sdk)");
  }
  const text = pickChoiceText(completion);
  if (!text) throw new ApiError("unavailable", "Провайдер LLM вернул пустой ответ");
  return { text, usage: estimateUsage(messageTexts(messages).join(" ").length, text.length) };
}
