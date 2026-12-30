import fs from "node:fs";
import path from "node:path";
import { ApiError } from "@/lib/api/types";
import { sttBlockSchema, type SttBlock } from "@/lib/integrations/types";
import { scrubPii } from "@/lib/server/ai/gateway";
import { readSttBlock } from "@/lib/server/secrets";
import { currentWorkspaceId, DEFAULT_WORKSPACE_ID } from "@/lib/server/workspaces/context";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";

/**
 * STT-шлюз (Волна 5, Шаг 18): единая точка распознавания голосовых сообщений для всех
 * каналов (Telegram voice/audio и вложения audio/voice адаптера мессенджеров).
 *
 * Драйверы (интерфейс transcribeAudio(buffer, mimeType, config)):
 *  — whisper: POST {baseUrl|https://api.openai.com}/v1/audio/transcriptions,
 *    multipart/form-data (file, model) — совместим с OpenAI; кастомный baseUrl покрывает
 *    Groq (https://api.groq.com, модель whisper-large-v3) и локальный whisper-сервер;
 *  — yandex: POST https://stt.api.cloud.yandex.net/speech/v1/stt:recognize — аудио
 *    base64-контентом в JSON (нативная поддержка oggopus), Api-Key + folderId облака.
 *
 * Защита квот и лимитов: длительность > 120 с или размер > 5 МБ — запрос до скачивания
 * файла и до вызова провайдера (checkSttLimits); каждый успешный/неуспешный вызов учитывается
 * в квотах воркспейса (ai-usage, счётчик sttRequests) и трассируется шагом «stt»
 * (ai-traces: провайдер, длительность, статус).
 *
 * 152-ФЗ: распознанный текст перед передачей в LLM обязан проходить обезличивание ПДн —
 * maskPiiForLlm() оборачивает scrubPii шлюза (телефоны РФ/международные и email →
 * плейсхолдеры [ТЕЛЕФОН_N] / [EMAIL_N]) и вызывается во всех точках, где текст голосового
 * уходит модели (хранилище при этом получает полный текст — оператор читает его как есть).
 */

/** Максимальная длительность аудио для STT, секунд (Telegram voice/audio отдают duration). */
export const STT_MAX_DURATION_SEC = 120;
/** Максимальный размер аудио для STT, байт (5 МБ; проверяется и до скачивания по file_size/content-length). */
export const STT_MAX_BYTES = 5 * 1024 * 1024;

export interface SttConfig {
  provider: "whisper" | "yandex";
  apiKey: string;
  baseUrl?: string;
  model?: string;
  folderId?: string;
}

export interface SttResult {
  text: string;
  provider: string;
  latencyMs: number;
  /** Длина распознанного текста (для трейса шага stt). */
  chars: number;
}

export interface SttDeps {
  fetchImpl?: typeof fetch;
}

/** Допустима ли запись для STT: лимиты проверяются ДО скачивания файла (по метаданным) и до вызова провайдера. */
export function checkSttLimits(durationSec?: number | null, bytes?: number | null): { ok: boolean; reason?: string } {
  if (durationSec !== null && durationSec !== undefined && durationSec > STT_MAX_DURATION_SEC) {
    return { ok: false, reason: `голосовое длиннее ${STT_MAX_DURATION_SEC} секунд (${Math.round(durationSec)})` };
  }
  if (bytes !== null && bytes !== undefined && bytes > STT_MAX_BYTES) {
    return { ok: false, reason: `аудио больше ${Math.round(STT_MAX_BYTES / (1024 * 1024))} МБ (${Math.round(bytes / (1024 * 1024))} МБ)` };
  }
  return { ok: true };
}

/** Обезличивание ПДн распознанного текста перед передачей в LLM (152-ФЗ; maskPii = scrubPii шлюза). */
export function maskPiiForLlm(text: string): string {
  return scrubPii(text).text;
}

/** Конфиг STT воркспейса; не настроен или не валиден — null (голосовые идут без распознавания). */
export function readSttConfig(): SttConfig | null {
  const block = readSttBlock();
  if (!block) return null;
  const parsed = sttBlockSchema.safeParse(block);
  return parsed.success ? (parsed.data as SttBlock) : null;
}

/** Многочастное поле формы: имя файла + содержимое (Blob + filename в FormData). */
function filePart(bytes: Buffer, mimeType: string): Blob {
  return new Blob([new Uint8Array(bytes)], { type: mimeType || "application/octet-stream" });
}

/** Whisper-совместимый драйвер (OpenAI /v1/audio/transcriptions; Groq и локальный сервер — через baseUrl). */
async function transcribeWhisper(bytes: Buffer, mimeType: string, config: SttConfig, deps: SttDeps): Promise<SttResult> {
  const base = (config.baseUrl?.trim() || "https://api.openai.com").replace(/\/+$/, "");
  const model = config.model?.trim() || "whisper-1";
  const form = new FormData();
  form.append("file", filePart(bytes, mimeType), "audio");
  form.append("model", model);
  const started = Date.now();
  const res = await (deps.fetchImpl ?? fetch)(`${base}/v1/audio/transcriptions`, {
    method: "POST",
    headers: { authorization: `Bearer ${config.apiKey}` },
    body: form
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new ApiError("unavailable", `STT whisper: HTTP ${res.status}${detail ? ` — ${detail}` : ""}`);
  }
  const data = (await res.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof data?.text === "string" ? data.text.trim() : "";
  if (!text) throw new ApiError("unavailable", "STT whisper: пустой ответ провайдера");
  return { text, provider: `whisper:${model}`, latencyMs: Date.now() - started, chars: text.length };
}

/** Yandex SpeechKit REST: аудио base64-контентом (нативный oggopus), Api-Key + folderId. */
async function transcribeYandex(bytes: Buffer, mimeType: string, config: SttConfig, deps: SttDeps): Promise<SttResult> {
  if (!config.folderId) throw new ApiError("validation", "STT yandex: не задан Folder ID облака (Настройки → AI и модели)");
  const started = Date.now();
  const res = await (deps.fetchImpl ?? fetch)("https://stt.api.cloud.yandex.net/speech/v1/stt:recognize", {
    method: "POST",
    headers: {
      authorization: `Api-Key ${config.apiKey}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      config: { specification: { languageCode: "ru-RU", audioEncoding: mimeType.includes("ogg") ? "OGG_OPUS" : "LINEAR16_PCM" } },
      audio: { content: bytes.toString("base64") },
      folderId: config.folderId
    })
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new ApiError("unavailable", `STT yandex: HTTP ${res.status}${detail ? ` — ${detail}` : ""}`);
  }
  const data = (await res.json().catch(() => null)) as { result?: unknown } | null;
  const text = typeof data?.result === "string" ? data.result.trim() : "";
  if (!text) throw new ApiError("unavailable", "STT yandex: пустой ответ провайдера");
  return { text, provider: "yandex-speechkit", latencyMs: Date.now() - started, chars: text.length };
}

/** Транскрибация: лимиты → драйвер провайдера → учёт квот и трейс шага stt. Ошибка — честный ApiError. */
export async function transcribeAudio(
  bytes: Buffer,
  mimeType: string,
  config: SttConfig,
  deps: SttDeps = {},
  ctx: { agentId?: string | null; conversationId?: string | null; bytes?: number; durationSec?: number | null } = {}
): Promise<SttResult> {
  const limits = checkSttLimits(ctx.durationSec, ctx.bytes ?? bytes.length);
  if (!limits.ok) throw new ApiError("validation", `STT: ${limits.reason} — лимит ${STT_MAX_DURATION_SEC} с / ${STT_MAX_BYTES / (1024 * 1024)} МБ`);
  if (bytes.length === 0) throw new ApiError("validation", "STT: пустое аудио");
  // Tenant mapping is revalidated before the provider call and again before local quota/trace writes.
  await assertTenantSideEffectAllowed();
  try {
    const result =
      config.provider === "yandex" ? await transcribeYandex(bytes, mimeType, config, deps) : await transcribeWhisper(bytes, mimeType, config, deps);
    await assertTenantSideEffectAllowed();
    bumpSttRequests();
    recordSttTrace({ agentId: ctx.agentId ?? null, conversationId: ctx.conversationId ?? null, provider: result.provider, latencyMs: result.latencyMs, status: "success", chars: result.chars });
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка STT";
    // Do not write an error trace after Tenant suspension/revocation; retain it only while mapping is active.
    await assertTenantSideEffectAllowed();
    recordSttTrace({ agentId: ctx.agentId ?? null, conversationId: ctx.conversationId ?? null, provider: config.provider, latencyMs: 0, status: "error", error: message });
    if (e instanceof ApiError) throw e;
    throw new ApiError("unavailable", `STT: ${message}`);
  }
}

/* ------------------------------------------ квоты и трейс воркспейса (та же механика шлюза) */

function wsKey(): string {
  const ws = currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID;
  return ws.replace(/[^A-Za-z0-9-]/g, "_").slice(0, 64);
}

function sttDataDir(name: string): string {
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

/** today() в формате YYYY-MM-DD (локальное время сервера). */
function today(): string {
  const d = new Date();
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Учитывает STT-запрос в квотах воркспейса: счётчик sttRequests за сутки в ai-usage/<ws>.json. */
export function bumpSttRequests(): void {
  const file = path.join(sttDataDir("ai-usage"), `${wsKey()}.json`);
  const cur = readJson<{ date: string; requests: number; promptTokens: number; completionTokens: number; totalTokens: number; sttRequests?: number }>(file);
  const fresh = cur?.date === today() ? cur : { date: today(), requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  writeJsonAtomic(file, { ...fresh, sttRequests: (fresh.sttRequests ?? 0) + 1 });
}

/**
 * Трейс шага stt: отдельная запись в ai-traces/<ws>.json с step="stt", провайдером и
 * длительностью распознавания (LLM-шаги этого диалога трассируются отдельно шлюзом).
 */
export function recordSttTrace(entry: { agentId?: string | null; conversationId?: string | null; provider: string; latencyMs: number; status: "success" | "error"; error?: string; chars?: number }): void {
  const file = path.join(sttDataDir("ai-traces"), `${wsKey()}.json`);
  const list = readJson<unknown[]>(file) ?? [];
  const trace = {
    id: `tr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    ts: Date.now(),
    step: "stt" as const,
    agentId: entry.agentId ?? null,
    conversationId: entry.conversationId ?? null,
    provider: entry.provider,
    model: null,
    fallback: false,
    sourceIds: [],
    webSearch: false,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    ...(entry.chars !== undefined ? { sttChars: entry.chars } : {}),
    latencyMs: entry.latencyMs,
    status: entry.status,
    ...(entry.error ? { error: entry.error.slice(0, 200) } : {})
  };
  writeJsonAtomic(file, [...(Array.isArray(list) ? list : []), trace].slice(-200));
}
