import { ApiError } from "@/lib/api/types";
import { emitEvent } from "@/lib/server/events/bus";

/**
 * Промпт 2.2 (Этап 2, Шаг 2/2) — жёсткий запрет скриптовых заглушек в продакшене.
 *
 * Единственная точка правды о том, разрешён ли scripted-fallback («демо-ответ по
 * правилам, не LLM»): он возможен ТОЛЬКО в dev/демо-режиме и в тестах. При
 * NODE_ENV === "production" любой путь без настроенного LLM-провайдера обязан:
 *  1) НЕ отвечать заглушкой — ни lib/scripted-reply.ts, ни локальные scriptedResult
 *     в lib/server/telegram/ai.ts и lib/server/mail/ai.ts;
 *  2) вернуть честную ошибку 503 unavailable с detail "ai_not_configured";
 *  3) перевести входящий диалог в режим «Требует человека» (handoff): запись
 *     ai.handoff.required в шину — колокольчик менеджеру.
 *
 * Правило для импортов: lib/scripted-reply.ts разрешено импортировать только тестам
 * (web/tests/**). Импорт в серверном или клиентском коде запрещён правилом
 * no-restricted-imports в eslint.config.mjs.
 */

/** Машиночитаемая причина «LLM-провайдер не настроен» (поле detail ответа 503). */
export const AI_NOT_CONFIGURED = "ai_not_configured";

/** Боевой режим? Читается при каждом вызове — тесты подменяют NODE_ENV точечно. */
export function isProductionMode(): boolean {
  return process.env.NODE_ENV === "production";
}

/** Разрешён ли scripted-fallback («демо-ответ по правилам»)? Только не в продакшене. */
export function scriptedFallbackAllowed(): boolean {
  return !isProductionMode();
}

/**
 * Запрет scripted-заглушки в продакшене: если провайдера нет и NODE_ENV=production,
 * публикует handoff-событие (колокольчик менеджеру) и бросает честную 503
 * unavailable/ai_not_configured. В dev/демо и тестах — no-op: вызывающий код
 * продолжает scripted-ветку.
 */
export function forbidScriptedFallback(
  scope: string,
  ctx: { agentId?: string | null; conversationId?: string | null } = {}
): void {
  if (scriptedFallbackAllowed()) return;
  void emitEvent("ai.handoff.required", {
    text: `Диалог требует человека: ${scope} без настроенного LLM-провайдера (скриптовая заглушка в продакшене запрещена). Ответьте клиенту вручную или подключите провайдера в «Интеграциях → ИИ-провайдер».`,
    payload: {
      ...(ctx.agentId ? { agentId: ctx.agentId } : {}),
      ...(ctx.conversationId ? { conversationId: ctx.conversationId } : {})
    }
  });
  throw new ApiError(
    "unavailable",
    `LLM-провайдер не настроен (${AI_NOT_CONFIGURED}): ${scope}. Скриптовая заглушка в боевом режиме отключена — диалог передан менеджеру («Требует человека»). Подключите провайдера в «Интеграциях → ИИ-провайдер».`,
    AI_NOT_CONFIGURED
  );
}
