/**
 * Этап 16: клиентские вызовы AI-маршрутов (только через сервер — ключ LLM в браузер не
 * попадает). Ответ всегда содержит честный источник: source "llm" — настоящий провайдер
 * из secrets.json. Этап 31 «Чистый старт»: демо-подмены ответов нет — без настроенного
 * провайдера маршрут отвечает честной ошибкой «в разработке» (503), ошибка отдаётся
 * вызывающему коду как текст, ответом она не подменяется.
 */

export interface AiReplyResult {
  text: string;
  source: "llm";
  provider: string | null;
  model: string | null;
  /** Пометка источника для показа под сообщением: «модель: …». */
  note: string;
  /** Волна 2 (Шаг 7): результат инструмента bookSlot (директива брони в ответе ИИ). */
  booking?: {
    date: string;
    time: string;
    name: string;
    contact: string;
    executed: boolean;
    requested?: boolean;
    error?: string;
    leadId: string | null;
  } | null;
}

export interface AiStatus {
  configured: boolean;
  provider: string | null;
  model: string | null;
  apiKeyMask: string | null;
}

export type AiScope = "dialog" | "test" | "boss";

/** Статус LLM-провайдера (ключ — только маска); падение сети — честная ошибка вызывающему. */
export async function fetchAiStatus(): Promise<AiStatus> {
  const res = await fetch("/api/ai/status");
  if (!res.ok) throw new Error("Не удалось получить статус ИИ-провайдера");
  return (await res.json()) as AiStatus;
}

/** Ответ AI-сотрудника; при недоступности сервиса или провайдера — честная ошибка. */
export async function requestAiReply(input: {
  scope: AiScope;
  message: string;
  agentId?: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  /** Изображения (этап 30): data-URL вложений — vision-анализ настроенным провайдером. */
  images?: string[];
}): Promise<AiReplyResult> {
  const res = await fetch("/api/ai/reply", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? "Сервис ИИ недоступен — попробуйте ещё раз");
  }
  return (await res.json()) as AiReplyResult;
}
