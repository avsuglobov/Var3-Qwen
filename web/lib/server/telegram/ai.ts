import { APP_NAME } from "@/lib/config";
import { ApiError } from "@/lib/api/types";
import { mailCategory, type TgMessage } from "@/lib/schemas";
import { createAiProvider, type AiMessage, type AiProvider } from "@/lib/server/ai/provider";
import { readAiBlock, readTelegramBlock } from "@/lib/server/secrets";
import { forbidScriptedFallback } from "@/lib/server/ai/production-guard";
import type { TelegramAiFlags } from "@/lib/integrations/types";

/**
 * AI-функции Telegram-сообщений (этап 22, решение пользователя — все три включены, каждую
 * можно выключить фиче-флагом в Настройках): саммари чата, классификация (спам / продажи /
 * поддержка / другое), черновик ответа в заданном тоне. Провайдер — адаптер этапа 16 (блок
 * ai в secrets.json); провайдер не настроен — в dev/демо честный scripted-fallback с пометкой
 * источника «scripted» (маркер «демо», не убирается); в продакшене (Промпт 2.2) заглушка
 * запрещена — честная 503 ai_not_configured + handoff «Требует человека». Сбой провайдера —
 * ApiError("unavailable"), ответ не выдумывается. Выключенный флаг — честная ошибка,
 * функция не вызывается.
 * Волна 1 (Шаг 2): сообщение, назначенное AI-сотруднику (маршрутизацией или вручную),
 * обрабатывается от его роли и инструкции — deps.agent.
 */

export type TgAiAction = "summary" | "classify" | "draft";
export type TgAiTone = "деловой" | "дружелюбный" | "короткий";

export interface TgAiResult {
  action: TgAiAction;
  /** Саммари/классификация/черновик. */
  text: string;
  /** "llm" — настоящий провайдер, "scripted" — демо-ответ по правилам (не LLM). */
  source: "llm" | "scripted";
  note: string;
}

/** Флаги блока с дефолтом «всё включено» (решение пользователя этапа 22). */
export function tgAiFlags(): TelegramAiFlags {
  return readTelegramBlock()?.aiFlags ?? { summary: true, classify: true, draft: true };
}

/** Проверка фиче-флага: выключенная функция даёт честную ошибку, а не демо-ответ. */
export function tgAiFlagOrThrow(action: TgAiAction): void {
  const flags = tgAiFlags();
  const enabled = action === "summary" ? flags.summary : action === "classify" ? flags.classify : flags.draft;
  if (!enabled) {
    const label = action === "summary" ? "Саммари" : action === "classify" ? "Классификация" : "Черновик ответа";
    throw new ApiError("unavailable", `${label} отключена фиче-флагом в Настройках → Telegram`);
  }
}

const BODY_LIMIT = 4000;

function messageContext(msg: Pick<TgMessage, "from" | "text" | "date" | "chatId">): string {
  const date = new Date(msg.date).toLocaleString("ru-RU");
  const text = msg.text?.trim() || "(текст не распознан — только медиа)";
  return `Сообщение в Telegram от ${msg.from} (chat ${msg.chatId}), ${date}.\nТекст:\n${text.slice(0, BODY_LIMIT)}`;
}

/** Скриптовый fallback классификации по ключевым словам (без провайдера; честная пометка). */
export function scriptedCategoryTg(msg: Pick<TgMessage, "text">): TgMessage["category"] {
  const all = (msg.text ?? "").toLowerCase();
  if (/подписк|рассылк|промо|скидк|акци|выигрыш|лотере|bitcoin|крипто/.test(all)) return "спам";
  if (/прайс|цен|стоимост|тариф|заказ|купить|счет|счёт|коммерческ/.test(all)) return "продажи";
  if (/проблем|ошибк|не работает|сбой|поддержк|помощь|вопрос|баг/.test(all)) return "поддержка";
  return "другое";
}

function systemPrompt(action: TgAiAction, tone: TgAiTone | null, agent?: { name: string; instruction: string }): string {
  // Волна 1 (Шаг 2): сообщение назначено AI-сотруднику (маршрутизацией или вручную) — промпт
  // строится от его роли и инструкции; не назначен — прежний промпт общего ассистента.
  const base = agent
    ? `Ты — AI-сотрудник «${agent.name}» отдела продаж ${APP_NAME}. Инструкция сотрудника: ${agent.instruction.trim() || "(инструкция не задана)"} Пиши по-русски. Не выдумывай фактов: чего нет в сообщении — не приписывай.`
    : `Ты — ассистент отдела продаж ${APP_NAME}. Пиши по-русски. Не выдумывай фактов: чего нет в сообщении — не приписывай.`;
  if (action === "summary") return `${base} Сделай краткое саммари сообщения: о чём оно, что требуется от получателя (2–4 предложения).`;
  if (action === "classify") return `${base} Классифицируй сообщение одним словом — ровно одна из категорий: спам, продажи, поддержка, другое. Ответь только словом категории.`;
  return `${base} Напиши черновик ответа на сообщение в тоне: ${tone ?? "деловой"}. Без приветствия не обходись, но по существу и не длиннее 8–10 предложений — стиль чата, коротко.`;
}

/** Демо-ответы scripted-fallback: саммари — первые предложения, черновик — шаблон с пометкой (тон — только у провайдера). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function scriptedResult(action: TgAiAction, msg: TgMessage, _tone: TgAiTone | null): TgAiResult {
  if (action === "classify") {
    const category = scriptedCategoryTg(msg) ?? "другое";
    return { action, text: category, source: "scripted", note: "демо-классификация по ключевым словам, не LLM" };
  }
  if (action === "summary") {
    const sentences = (msg.text ?? "").split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 2).join(" ");
    const text = sentences.trim() ? `Сообщение от ${msg.from}: ${sentences.trim()}` : "Текст не распознан — саммари недоступно без провайдера.";
    return { action, text, source: "scripted", note: "демо-саммари по сценарию, не LLM" };
  }
  const category = scriptedCategoryTg(msg);
  const opener = category === "поддержка" ? "Спасибо за обращение — проверяем описанную проблему и вернёмся с решением." : category === "продажи" ? "Спасибо за интерес — уточните объём и сроки, подготовим предложение." : "Спасибо за сообщение.";
  return { action, text: `${opener}\n\n(демо-черновик по сценарию, не LLM — подключите блок ai в secrets.json для полной генерации)`, source: "scripted", note: "демо-черновик по сценарию, не LLM" };
}

/** Вызов AI-функции сообщения; deps.providerFactory инъекцируется в unit-тестах (без сети и затрат); deps.agent — контекст назначенного сотрудника (Волна 1, Шаг 2). */
export async function tgAi(action: TgAiAction, msg: TgMessage, tone: TgAiTone | null, deps: { providerFactory?: (config: import("@/lib/integrations/types").AiBlock) => AiProvider; agent?: { name: string; instruction: string } } = {}): Promise<TgAiResult> {
  const config = readAiBlock();
  if (!config) {
    // Промпт 2.2: в продакшене scripted-заглушка запрещена — честная 503 ai_not_configured
    // + handoff «Требует человека» (колокольчик). В dev/демо — прежний scripted-ответ.
    forbidScriptedFallback(`ИИ-функция Telegram «${action}»`);
    return scriptedResult(action, msg, tone);
  }

  const messages: AiMessage[] = [
    { role: "system", content: systemPrompt(action, tone, deps.agent) },
    { role: "user", content: messageContext(msg) }
  ];
  const provider = (deps.providerFactory ?? createAiProvider)(config);
  let text: string;
  try {
    text = await provider.complete(messages);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError("unavailable", "Провайдер LLM недоступен — попробуйте позже или проверьте блок ai в secrets.json");
  }
  if (action === "classify") {
    const normalized = text.trim().toLowerCase().replace(/[.»"]+/g, "");
    const matched = (mailCategory.options as readonly string[]).find((c) => normalized.includes(c));
    return { action, text: matched ?? "другое", source: "llm", note: provider.model ? `модель: ${provider.model}` : "ответ LLM" };
  }
  return { action, text: text.trim(), source: "llm", note: provider.model ? `модель: ${provider.model}` : "ответ LLM" };
}
