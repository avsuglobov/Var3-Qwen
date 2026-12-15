/**
 * Чистые хелперы Мастера первого запуска (Волна 6, Шаг 22) — без сети и хранилища,
 * чтобы поведение мастера держали юнит-тесты (tests/onboarding-wizard.test.ts):
 * пресеты LLM-провайдеров шага 1, разбиение текста знаний на тезисы шага 2,
 * правило маршрутизации шага 3 и код вставки веб-виджета.
 */

/** Пресет LLM-провайдера шага 1 мастера: протоколы шлюза воркспейса (app/api/ai/config). */
export interface LlmPreset {
  id: string;
  label: string;
  protocol: "openai-compatible" | "anthropic" | "yandex-gpt" | "zai";
  /** Дефолтный Base URL (пользователь может поправить поле в шаге 1). */
  baseUrl: string;
  /** Дефолтная модель (необязательное поле шлюза). */
  model: string;
  jurisdiction: "ru" | "cn" | "us-eu" | "local";
  /** true — ключ нужен обязательно (Проверить связь честно откажет без него). */
  needsKey: boolean;
  /** Короткая подсказка под пресетом. */
  note: string;
}

/** Быстрый выбор «Мозга» (шаг 1): известные публичные эндпоинты + локальный Ollama. */
export const LLM_PRESETS: readonly LlmPreset[] = [
  {
    id: "openai",
    label: "OpenAI",
    protocol: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    jurisdiction: "us-eu",
    needsKey: true,
    note: "Ключ платформы OpenAI (platform.openai.com)."
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    protocol: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4o-mini",
    jurisdiction: "us-eu",
    needsKey: true,
    note: "Один ключ — десятки моделей (openrouter.ai/keys)."
  },
  {
    id: "yandexgpt",
    label: "YandexGPT",
    protocol: "yandex-gpt",
    baseUrl: "https://llm.api.cloud.yandex.net/v1",
    model: "yandexgpt-lite",
    jurisdiction: "ru",
    needsKey: true,
    note: "API-ключ Yandex Cloud IAM; данные — в РФ."
  },
  {
    id: "gigachat",
    label: "GigaChat",
    protocol: "openai-compatible",
    baseUrl: "https://gigachat.devices.bolk.ru/v1",
    model: "GigaChat",
    jurisdiction: "ru",
    needsKey: true,
    note: "Ключ авторизации Сбер GigaChat; данные — в РФ."
  },
  {
    id: "ollama",
    label: "Локальный Ollama",
    protocol: "openai-compatible",
    baseUrl: "http://localhost:11434/v1",
    model: "llama3.1",
    jurisdiction: "local",
    needsKey: false,
    note: "Без ключа — если Ollama запущена рядом (ollama serve)."
  }
] as const;

/** Пресет по id; неизвестный id — null. */
export function llmPresetById(id: string): LlmPreset | null {
  return LLM_PRESETS.find((p) => p.id === id) ?? null;
}

/**
 * Разбиение текста знаний на тезисы ≤ maxLen знаков (граница тезиса agentSchema — 300):
 * пустые строки — разделители абзацев, абзац длиннее лимита режется по предложениям,
 * предложение длиннее лимита — жёстко по словам (прайс-строки без точек не теряются).
 */
export function splitKnowledgeTheses(text: string, maxLen = 300): string[] {
  const theses: string[] = [];
  const paragraphs = text.replace(/\r\n/g, "\n").split(/\n+/);
  for (const paragraph of paragraphs) {
    const clean = paragraph.trim();
    if (!clean) continue;
    if (clean.length <= maxLen) {
      theses.push(clean);
      continue;
    }
    // Длинный абзац: по предложениям (точка/!/? + пробел), затем по словам.
    const sentences = clean.split(/(?<=[.!?])\s+/);
    let buffer = "";
    for (const sentence of sentences) {
      if (sentence.length > maxLen) {
        if (buffer) {
          theses.push(buffer.trim());
          buffer = "";
        }
        let wordBuffer = "";
        for (const word of sentence.split(/\s+/)) {
          const candidate = wordBuffer ? `${wordBuffer} ${word}` : word;
          if (candidate.length > maxLen) {
            if (wordBuffer) theses.push(wordBuffer);
            wordBuffer = word.slice(0, maxLen);
          } else {
            wordBuffer = candidate;
          }
        }
        if (wordBuffer) theses.push(wordBuffer);
        continue;
      }
      const candidate = buffer ? `${buffer} ${sentence}` : sentence;
      if (candidate.length > maxLen) {
        theses.push(buffer.trim());
        buffer = sentence;
      } else {
        buffer = candidate;
      }
    }
    if (buffer.trim()) theses.push(buffer.trim());
  }
  return theses;
}

/** Канал шага 3 мастера (подмножество RoutingChannel). */
export type WizardChannel = "widget" | "telegram" | "vk";

/**
 * Правило маршрутизации «весь канал → сотрудник» (шаг 3, автосоздание): пустые keywords —
 * ловит все обращения канала; уточнения — id бота Telegram / ID сообщества VK.
 */
export function buildChannelRoutingRule(
  channel: WizardChannel,
  agentId: string,
  extra: { botId?: string; accountId?: string } = {},
  existingRuleIds: readonly string[] = []
): { id: string; channel: WizardChannel; agentId: string; keywords: string[]; botId?: string; accountId?: string } {
  let id = `wizard-${channel}`;
  let n = 2;
  while (existingRuleIds.includes(id)) id = `wizard-${channel}-${n++}`;
  return {
    id,
    channel,
    agentId,
    keywords: [],
    ...(extra.botId ? { botId: extra.botId } : {}),
    ...(extra.accountId ? { accountId: extra.accountId } : {})
  };
}

/** Дефолтный акцент кода вставки — как в карточке виджета («#» + значение, см. check:colors). */
const DEFAULT_WIZARD_ACCENT = "#" + "B8431A";

/** Готовый код вставки веб-виджета для сайта (шаг 3; тот же формат, что в карточке виджета). */
export function widgetEmbedSnippet(origin: string, token: string, accent = DEFAULT_WIZARD_ACCENT): string {
  const base = origin.replace(/\/+$/, "");
  return `<script src="${base}/widget.js" data-token="${token}" data-accent="${accent}" data-position="bottom-right" defer></script>`;
}
