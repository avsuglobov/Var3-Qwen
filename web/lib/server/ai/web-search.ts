import { randomUUID } from "node:crypto";
import { scrubPii } from "@/lib/server/ai/gateway";
import { recordAiProviderUsage } from "@/lib/server/saas/ai-provider-usage-runtime";
import type { WebSearchBlock } from "@/lib/integrations/types";

/**
 * Волна 1, Шаг 4 — веб-поиск для AI-сотрудников. performWebSearch(query, config, deps) —
 * единая точка поиска для конвейера ответов (reply.ts): запрос обезличивается (scrubPii —
 * телефоны/email в реплике не уходят наружу), вызывается поисковый провайдер воркспейса
 * (Serper / Tavily / DuckDuckGo-фолбэк без ключа), возвращаются до num результатов
 * { title, url, snippet }. Сеть — через deps.fetchImpl (инъекция в тестах, без реальных
 * запросов); таймаут 10 с; ошибки провайдера — честный текст с причиной, а не выдуманные
 * результаты.
 *
 * Результаты — НЕДОВЕРЕННЫЙ внешний контент: обёртку <untrusted_search_results> с
 * экранированием разделителей делает reply.ts (buildWebSearchResultsBlock), как и для
 * реплики пользователя — результатам поиска нельзя позволять менять роль модели.
 */

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface WebSearchDeps {
  fetchImpl?: typeof fetch;
  operationId?: string;
}

const SEARCH_TIMEOUT_MS = 10_000;

function isAmbiguousSearchFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (error instanceof Error && /timeout|timed out|aborted|network/i.test(error.message)) return true;
  return error instanceof Error && /HTTP (408|429|5\\d\\d)\\b/.test(error.message);
}

async function fetchJson(url: string, init: RequestInit, deps: WebSearchDeps): Promise<unknown> {
  const impl = deps.fetchImpl ?? fetch;
  const res = await impl(url, { ...init, signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new Error(`HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  return res.json();
}

/** Serper (Google-совместимый): POST /search, заголовок X-API-KEY, результаты в organic[]. */
async function searchSerper(query: string, apiKey: string, num: number, deps: WebSearchDeps): Promise<WebSearchResult[]> {
  const body = (await fetchJson("https://google.serper.dev/search", {
    method: "POST",
    headers: { "content-type": "application/json", "X-API-KEY": apiKey },
    body: JSON.stringify({ q: query, num })
  }, deps)) as { organic?: Array<{ title?: string; link?: string; snippet?: string }> };
  return (body.organic ?? [])
    .filter((r) => typeof r.link === "string" && r.link.length > 0)
    .slice(0, num)
    .map((r) => ({ title: (r.title ?? "").slice(0, 300), url: r.link!, snippet: (r.snippet ?? "").slice(0, 500) }));
}

/** Tavily: POST /search, api_key в теле, результаты в results[{title,url,content}]. */
async function searchTavily(query: string, apiKey: string, num: number, deps: WebSearchDeps): Promise<WebSearchResult[]> {
  const body = (await fetchJson("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ api_key: apiKey, query, max_results: num })
  }, deps)) as { results?: Array<{ title?: string; url?: string; content?: string }> };
  return (body.results ?? [])
    .filter((r) => typeof r.url === "string" && r.url.length > 0)
    .slice(0, num)
    .map((r) => ({ title: (r.title ?? "").slice(0, 300), url: r.url!, snippet: (r.content ?? "").slice(0, 500) }));
}

/**
 * DuckDuckGo-фолбэк без ключа: lite-страница с результатами, разбор result-link/result-snippet;
 * ссылки приходят через редирект //duckduckgo.com/l/?uddg=<urlencoded> — разворачиваются.
 * Разбор HTML регулярками — осознанный компромисс бесплатного фолбэка; пустой разбор —
 * честно пустой список (не выдуманные результаты).
 */
async function searchDuckDuckGo(query: string, num: number, deps: WebSearchDeps): Promise<WebSearchResult[]> {
  const impl = deps.fetchImpl ?? fetch;
  const res = await impl(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`, {
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    headers: { "user-agent": "Mozilla/5.0 (compatible; AIWorkspace/1.0)" }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const results: WebSearchResult[] = [];
  const linkRe = /<a[^>]+class="result-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let match: RegExpExecArray | null;
  while ((match = linkRe.exec(html)) !== null && results.length < num) {
    let url = match[1] ?? "";
    const title = (match[2] ?? "").replace(/<[^>]+>/g, "").trim();
    const uddg = /[?&]uddg=([^&"]+)/.exec(url);
    if (uddg) url = decodeURIComponent(uddg[1] ?? "");
    if (!url.startsWith("http") || !title) continue;
    results.push({ title: title.slice(0, 300), url, snippet: "" });
  }
  // Сниппеты: парные блоки result-snippet по порядку ссылок.
  const snippetRe = /<td[^>]*class="result-snippet"[^>]*>([\s\S]*?)<\/td>/g;
  for (let i = 0; i < results.length; i += 1) {
    const s = snippetRe.exec(html)?.[1];
    if (s) results[i]!.snippet = s.replace(/<[^>]+>/g, "").trim().slice(0, 500);
  }
  return results;
}

/**
 * Поиск по реплике/запросу. ПДн: телефон/email из запроса обезличиваются до отправки наружу
 * (scrubPii gateway — тот же механизм, что и перед LLM). Конфигурация не задана или ключ
 * отсутствует у ключевого провайдера — честная ошибка с подсказкой, а не пустой поиск.
 */
export async function performWebSearch(
  query: string,
  config: WebSearchBlock,
  deps: WebSearchDeps = {}
): Promise<WebSearchResult[]> {
  const scrubbed = scrubPii(query).text;
  const num = config.num ?? 5;
  const operationId = deps.operationId ?? randomUUID();
  const persistOutcome = async (outcome: "confirmed" | "unknown", count = 0): Promise<void> => {
    try {
      await recordAiProviderUsage({
        operationId, category: "search", provider: config.provider, model: null,
        promptTokens: 0, completionTokens: 0, totalTokens: 0, fallbackUsed: false,
        usageUnit: "requests", usageAmount: count, outcome
      });
    } catch (error) {
      console.error("[web-search] tenant usage persistence failed", error);
    }
  };
  let providerStarted = false;
  try {
    let results: WebSearchResult[];
    switch (config.provider) {
      case "serper":
        if (!config.apiKey) throw new Error("Serper выбран, но API-ключ не задан (Настройки → API → Веб-поиск)");
        providerStarted = true;
        results = await searchSerper(scrubbed, config.apiKey, num, deps);
        break;
      case "tavily":
        if (!config.apiKey) throw new Error("Tavily выбран, но API-ключ не задан (Настройки → API → Веб-поиск)");
        providerStarted = true;
        results = await searchTavily(scrubbed, config.apiKey, num, deps);
        break;
      case "duckduckgo":
        providerStarted = true;
        results = await searchDuckDuckGo(scrubbed, num, deps);
        break;
      default: {
        const never: never = config.provider;
        throw new Error(`Неизвестный поисковый провайдер: ${String(never)}`);
      }
    }
    await persistOutcome("confirmed", 1);
    return results;
  } catch (error) {
    if (providerStarted && isAmbiguousSearchFailure(error)) await persistOutcome("unknown", 0);
    throw error;
  }
}
