import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_WORKSPACE_ID } from "@/lib/server/workspaces/context";
import { runWithWorkspace } from "@/lib/server/workspaces/context";

/**
 * Промпт 2.1 (Этап 2, Шаг 1/2) — универсальный мульти-провайдерный шлюз:
 *  1) форматы API openai-compatible / anthropic / yandex-gpt и произвольный Base URL;
 *  2) fallback на резервного провайдера при отказе основного (503);
 *  3) маскирование и обратная подстановка телефона/email (защита ПДн);
 *  4) превышение суточного лимита токенов → handoff («Требует человека»), не 500;
 *  5) изоляция трассировки (/api/ai/traces) между разными workspaceId.
 * Сеть не используется: fetchImpl — заглушки, capturing URL/заголовки/тело.
 */

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-prod-"));

import { completeWithProfile, type AiMessage } from "@/lib/server/ai/provider";
import { piiScrubbingEnabled, readTraces, restorePii, runGateway, scrubPii } from "@/lib/server/ai/gateway";
import { readAiBlock, readAiGatewayBlock, writeAiGatewayBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { GET as tracesRoute } from "@/app/api/ai/traces/route";
import { tgAi } from "@/lib/server/telegram/ai";
import type { TgMessage } from "@/lib/schemas";
import type { AiProviderProfile } from "@/lib/integrations/types";

const json = async (res: Response): Promise<{ status: number; body: unknown }> => {
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};

const messages = (text = "Сообщение клиента"): AiMessage[] => [
  { role: "system", content: "Ты — AI-сотрудник." },
  { role: "user", content: text }
];

const profile = (over: Partial<AiProviderProfile>): AiProviderProfile => ({
  id: "pv-test",
  name: "Тестовый провайдер",
  protocol: "openai-compatible",
  baseUrl: "https://api.example.com/v1",
  apiKey: "sk-test-1234567890",
  model: "test-model",
  jurisdiction: "us-eu",
  ...over
});

/** Ответ OpenAI-совместимого провайдера с usage. */
const openaiBody = (text = "Ответ модели"): unknown => ({
  choices: [{ message: { content: text } }],
  usage: { prompt_tokens: 21, completion_tokens: 9, total_tokens: 30 }
});

interface CapturedCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** fetch-заглушка: перехватывает вызовы и отвечает по сценариям (url → статус/тело). */
function stubFetch(routes: Array<{ match: (c: CapturedCall) => boolean; status: number; body?: unknown; text?: string }>): { fetchImpl: typeof fetch; calls: CapturedCall[] } {
  const calls: CapturedCall[] = [];
  const impl = (async (url: unknown, init?: RequestInit) => {
    const rawHeaders = init?.headers;
    const headers: Record<string, string> = rawHeaders instanceof Headers ? Object.fromEntries([...rawHeaders.entries()]) : Object.assign({}, rawHeaders as Record<string, string> | undefined);
    const call: CapturedCall = { url: String(url), method: init?.method ?? "GET", headers, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {} };
    calls.push(call);
    const route = routes.find((r) => r.match(call));
    if (!route) throw new Error(`нет сценария для ${String(url)}`);
    return new Response(route.text ?? (route.body === undefined ? null : JSON.stringify(route.body)), { status: route.status, headers: { "content-type": "application/json" } }) as unknown as Response;
  }) as typeof fetch;
  return { fetchImpl: impl, calls };
}

/** Настраивает шлюз воркспейса в текущем workspace-контексте. */
function setupGateway(providers: AiProviderProfile[], extra: { primaryId?: string; fallbackId?: string; maxTokensPerDay?: number; maxRequestsPerDay?: number } = {}): void {
  writeAiGatewayBlock({
    providers,
    ...(extra.primaryId ? { primaryId: extra.primaryId } : {}),
    ...(extra.fallbackId ? { fallbackId: extra.fallbackId } : {}),
    timeoutMs: 5000,
    maxRequestsPerDay: extra.maxRequestsPerDay ?? 500,
    maxTokensPerDay: extra.maxTokensPerDay ?? 500_000
  });
}

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.reset();
});

afterEach(() => {
  delete process.env.AIWS_SECURE_COOKIE;
});

/* -------------------------------------- 1. форматы API и произвольный Base URL */

describe("форматы API: openai-compatible, anthropic, yandex-gpt и произвольный Base URL", () => {
  it("openai-compatible: POST {baseUrl}/chat/completions, Bearer, model, расход токенов из usage", async () => {
    const { fetchImpl, calls } = stubFetch([{ match: (c) => c.url.includes("/chat/completions"), status: 200, body: openaiBody("Открытый ответ") }]);
    const p = profile({ baseUrl: "https://custom.vendor.io/api" });
    const r = await completeWithProfile(messages(), p, { fetchImpl }, 5000);
    expect(r.text).toBe("Открытый ответ");
    expect(r.usage).toEqual({ promptTokens: 21, completionTokens: 9, totalTokens: 30 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://custom.vendor.io/api/chat/completions");
    expect(calls[0]!.headers.authorization).toBe("Bearer sk-test-1234567890");
    expect(calls[0]!.body.model).toBe("test-model");
  });

  it("anthropic: POST {baseUrl}/v1/messages, x-api-key + anthropic-version, system отдельно, usage", async () => {
    const { fetchImpl, calls } = stubFetch([
      { match: (c) => c.url.includes("/v1/messages"), status: 200, body: { content: [{ type: "text", text: "Ответ Claude" }], usage: { input_tokens: 40, output_tokens: 12 } } }
    ]);
    const p = profile({ protocol: "anthropic", baseUrl: "https://api.anthropic.com" });
    const r = await completeWithProfile(messages(), p, { fetchImpl }, 5000);
    expect(r.text).toBe("Ответ Claude");
    expect(r.usage).toEqual({ promptTokens: 40, completionTokens: 12, totalTokens: 52 });
    expect(calls[0]!.url).toBe("https://api.anthropic.com/v1/messages");
    expect(calls[0]!.headers["x-api-key"]).toBe("sk-test-1234567890");
    expect(calls[0]!.headers["anthropic-version"]).toBe("2023-06-01");
    expect(calls[0]!.body.system).toBe("Ты — AI-сотрудник.");
    expect(Array.isArray(calls[0]!.body.messages)).toBe(true);
  });

  it("yandex-gpt: Api-Key + x-folder-id, modelUri gpt://{folder}/{model}, ответ из alternatives", async () => {
    const { fetchImpl, calls } = stubFetch([
      { match: (c) => c.url.includes("/foundationModels/v1/completion"), status: 200, body: { result: { alternatives: [{ message: { text: "Ответ YandexGPT" } }], usage: { inputTextTokens: 33, completionTokens: 7, totalTokens: 40 } } } }
    ]);
    const p = profile({ protocol: "yandex-gpt", baseUrl: "https://llm.api.cloud.yandex.net", yandexFolderId: "b1gfolder" });
    const r = await completeWithProfile(messages(), p, { fetchImpl }, 5000);
    expect(r.text).toBe("Ответ YandexGPT");
    expect(r.usage).toEqual({ promptTokens: 33, completionTokens: 7, totalTokens: 40 });
    expect(calls[0]!.headers.authorization).toBe("Api-Key sk-test-1234567890");
    expect(calls[0]!.headers["x-folder-id"]).toBe("b1gfolder");
    expect(calls[0]!.body.modelUri).toBe("gpt://b1gfolder/test-model");
  });

  it("некорректная конфигурация профиля → validation до сети (нет baseUrl)", async () => {
    const { fetchImpl, calls } = stubFetch([]);
    await expect(completeWithProfile(messages(), profile({ baseUrl: undefined }), { fetchImpl }, 5000)).rejects.toMatchObject({ code: "validation" });
    expect(calls).toHaveLength(0);
  });
});

/* -------------------------------------- 2. fallback при отказе основного */

describe("fallback: автоматический переход на резервного провайдера (503)", () => {
  it("основной отвечает 503 трижды (ретраи), вызов уходит в резерв и возвращает ответ", async () => {
    await runWithWorkspace("ws-fallback", async () => {
      const primary = profile({ id: "pv-main", name: "YandexGPT Продакшн", protocol: "yandex-gpt", baseUrl: "https://llm.api.cloud.yandex.net", jurisdiction: "ru" });
      const backup = profile({ id: "pv-backup", name: "DeepSeek API", baseUrl: "https://api.deepseek.com/v1" });
      setupGateway([primary, backup], { primaryId: "pv-main", fallbackId: "pv-backup" });
      const { fetchImpl, calls } = stubFetch([
        { match: (c) => c.url.includes("yandex"), status: 503, body: { error: "overloaded" } },
        { match: (c) => c.url.includes("deepseek"), status: 200, body: openaiBody("Ответ от резерва") }
      ]);
      const r = await runGateway(messages(), { agentId: "ag-1", fetchImpl });
      expect(r.text).toBe("Ответ от резерва");
      expect(r.fallbackUsed).toBe(true);
      expect(r.provider).toBe("DeepSeek API");
      expect(r.note).toContain("резервный провайдер");
      // Основной: 1 вызов + 2 повтора на 503; резерв: 1 вызов
      expect(calls.filter((c) => c.url.includes("yandex")).length).toBe(3);
      expect(calls.filter((c) => c.url.includes("deepseek")).length).toBe(1);
      const traces = readTraces();
      expect(traces[0]!.fallback).toBe(true);
      expect(traces[0]!.provider).toBe("DeepSeek API");
    });
  });

  it("без настроенного резерва ошибка основного возвращается честно", async () => {
    await runWithWorkspace("ws-nofallback", async () => {
      setupGateway([profile({ id: "pv-main", name: "Одинокий" })], { primaryId: "pv-main" });
      const { fetchImpl } = stubFetch([{ match: () => true, status: 503, body: {} }]);
      await expect(runGateway(messages(), { fetchImpl })).rejects.toMatchObject({ code: "unavailable" });
    });
  });

  it("validation-ошибка основного (битый профиль) не ретраится — сразу резерв", async () => {
    await runWithWorkspace("ws-broken", async () => {
      const broken = profile({ id: "pv-main", name: "Без адреса", baseUrl: undefined, protocol: "anthropic" });
      const backup = profile({ id: "pv-backup", name: "Резерв", baseUrl: "https://api.deepseek.com/v1" });
      setupGateway([broken, backup], { primaryId: "pv-main", fallbackId: "pv-backup" });
      const { fetchImpl, calls } = stubFetch([{ match: (c) => c.url.includes("deepseek"), status: 200, body: openaiBody("Ответ") }]);
      const r = await runGateway(messages(), { fetchImpl });
      expect(r.fallbackUsed).toBe(true);
      expect(calls.filter((c) => c.url.includes("deepseek")).length).toBe(1);
    });
  });
});

/* -------------------------------------- 3. защита ПДн */

describe("защита ПДн: маскирование и обратная подстановка", () => {
  it("scrubPii: телефон РФ, международный и email → [ТЕЛЕФОН_N] / [EMAIL_N]", () => {
    const r = scrubPii("Клиент Иван, тел. +7 912 345-67-89 или 8 (495) 111-22-33, почта ivan@example.com, резерв +1 212 555-01-10.");
    expect(r.text).not.toContain("+7 912 345-67-89");
    expect(r.text).not.toContain("8 (495) 111-22-33");
    expect(r.text).not.toContain("ivan@example.com");
    expect(r.text).not.toContain("+1 212 555-01-10");
    expect(r.text).toContain("[ТЕЛЕФОН_1]");
    expect(r.text).toContain("[ТЕЛЕФОН_2]");
    expect(r.text).toContain("[EMAIL_1]");
    expect(r.text).toContain("[ТЕЛЕФОН_3]");
    expect(r.map.get("[ТЕЛЕФОН_1]")).toContain("912 345-67-89");
    expect(r.map.get("[EMAIL_1]")).toBe("ivan@example.com");
    // Обратная подстановка возвращает исходные значения
    const reply = "Свяжитесь по [ТЕЛЕФОН_1] или напишите на [EMAIL_1].";
    expect(restorePii(reply, r.map)).toContain("+7 912 345-67-89");
    expect(restorePii(reply, r.map)).toContain("ivan@example.com");
  });

  it("jurisdiction cn/us-eu → обезличивание включено автоматически; ru/local — выключено", () => {
    expect(piiScrubbingEnabled(profile({ jurisdiction: "cn" }))).toBe(true);
    expect(piiScrubbingEnabled(profile({ jurisdiction: "us-eu" }))).toBe(true);
    expect(piiScrubbingEnabled(profile({ jurisdiction: "ru" }))).toBe(false);
    expect(piiScrubbingEnabled(profile({ jurisdiction: "local" }))).toBe(false);
    // Тумблер управляется вручную поверх авто-дефолта
    expect(piiScrubbingEnabled(profile({ jurisdiction: "ru", piiScrubbing: true }))).toBe(true);
    expect(piiScrubbingEnabled(profile({ jurisdiction: "cn", piiScrubbing: false }))).toBe(false);
  });

  it("runGateway: ПДн не уходит провайдеру, в ответе восстанавливаются исходные значения", async () => {
    await runWithWorkspace("ws-pii", async () => {
      setupGateway([profile({ id: "pv-1", name: "Внешний LLM", jurisdiction: "cn" })], { primaryId: "pv-1" });
      const { fetchImpl, calls } = stubFetch([{ match: () => true, status: 200, body: openaiBody("Позвоните на [ТЕЛЕФОН_1] или напишите на [EMAIL_1].") }]);
      const r = await runGateway([{ role: "user", content: "Клиент Пётр, телефон +7 926 111-22-33, email petr@company.ru" }], { fetchImpl });
      const sentBody = JSON.stringify(calls[0]!.body);
      expect(sentBody).not.toContain("926 111-22-33");
      expect(sentBody).not.toContain("petr@company.ru");
      expect(sentBody).toContain("[ТЕЛЕФОН_1]");
      expect(sentBody).toContain("[EMAIL_1]");
      expect(r.text).toContain("+7 926 111-22-33");
      expect(r.text).toContain("petr@company.ru");
    });
  });
});

/* -------------------------------------- 4. квоты → handoff */

describe("суточные лимиты: превышение → handoff «Требует человека», не 500", () => {
  it("после исчерпания лимита токенов — rate_limit 429, трейс quota_exceeded, колокольчик менеджеру", async () => {
    await runWithWorkspace("ws-quota", async () => {
      setupGateway([profile({ id: "pv-1", name: "Основной" })], { primaryId: "pv-1", maxTokensPerDay: 1000 });
      const successFetch = stubFetch([{ match: () => true, status: 200, body: { choices: [{ message: { content: "Ответ" } }], usage: { prompt_tokens: 600, completion_tokens: 400, total_tokens: 1000 } } }]);
      await runGateway(messages(), { fetchImpl: successFetch.fetchImpl }); // 1000 токенов — лимит достигнут
      const bellBefore = (await getServerStore().api.notifications.list()).filter((n) => n.type === "ai.handoff.required").length;
      await expect(runGateway(messages(), { fetchImpl: successFetch.fetchImpl })).rejects.toMatchObject({ code: "rate_limit" });
      const traces = readTraces();
      expect(traces[0]!.status).toBe("quota_exceeded");
      // Колокольчик: новая запись ai.handoff.required для менеджера
      await new Promise((r) => setTimeout(r, 30));
      const bellAfter = (await getServerStore().api.notifications.list()).filter((n) => n.type === "ai.handoff.required").length;
      expect(bellAfter).toBe(bellBefore + 1);
    });
  });

  it("лимит запросов в сутки: N-й успешный, (N+1)-й → rate_limit", async () => {
    await runWithWorkspace("ws-quota2", async () => {
      setupGateway([profile({ id: "pv-1", name: "Основной" })], { primaryId: "pv-1", maxRequestsPerDay: 2, maxTokensPerDay: 500_000 });
      const { fetchImpl } = stubFetch([{ match: () => true, status: 200, body: { choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 } } }]);
      await runGateway(messages(), { fetchImpl });
      await runGateway(messages(), { fetchImpl });
      await expect(runGateway(messages(), { fetchImpl })).rejects.toMatchObject({ code: "rate_limit" });
    });
  });
});

/* -------------------------------------- 5. изоляция трассировки по workspaceId */

describe("трассировка: изоляция между workspaceId и доступ admin", () => {
  it("записи разных воркспейсов не смешиваются; GET /api/ai/traces отдаёт только свой воркспейс", async () => {
    const mk = (name: string): AiProviderProfile => profile({ id: "pv-1", name, baseUrl: `https://${name}.example.com/v1` });
    const success = (text: string) => stubFetch([{ match: () => true, status: 200, body: openaiBody(text) }]);

    await runWithWorkspace("ws-a", async () => {
      setupGateway([mk("wsa-provider")], { primaryId: "pv-1" });
      await runGateway(messages("воркспейс A"), { fetchImpl: success("ответ A").fetchImpl });
    });
    await runWithWorkspace("ws-b", async () => {
      setupGateway([mk("wsb-provider")], { primaryId: "pv-1" });
      await runGateway(messages("воркспейс B"), { fetchImpl: success("ответ B").fetchImpl });
      await runGateway(messages("воркспейс B, второй"), { fetchImpl: success("ответ B2").fetchImpl });
    });

    // В каждом воркспейсе — только его записи (и только его провайдер)
    await runWithWorkspace("ws-a", async () => {
      const traces = readTraces();
      expect(traces).toHaveLength(1);
      expect(traces[0]!.provider).toBe("wsa-provider");
      const res = await json(await tracesRoute(new Request("http://x/api/ai/traces")));
      expect(res.status).toBe(200);
      const body = res.body as { traces: Array<{ provider: string | null }>; usageToday: { requests: number } };
      expect(body.traces).toHaveLength(1);
      expect(body.traces[0]!.provider).toBe("wsa-provider");
      expect(body.usageToday.requests).toBe(1);
    });
    await runWithWorkspace("ws-b", async () => {
      const traces = readTraces();
      expect(traces).toHaveLength(2);
      const res = await json(await tracesRoute(new Request("http://x/api/ai/traces")));
      expect((res.body as { traces: unknown[] }).traces).toHaveLength(2);
    });

    // Шлюз воркспейса тоже изолирован: в ws-b свой список провайдеров
    await runWithWorkspace("ws-b", () => {
      expect(readAiGatewayBlock()?.providers[0]!.name).toBe("wsb-provider");
    });
    // default-воркспейс ничего не унаследовал
    await runWithWorkspace(DEFAULT_WORKSPACE_ID, () => {
      expect(readTraces()).toHaveLength(0);
    });
  });

  it("ротация: хранятся не более 200 последних записей", async () => {
    await runWithWorkspace("ws-rotate", async () => {
      setupGateway([profile({ id: "pv-1", name: "Основной" })], { primaryId: "pv-1", maxRequestsPerDay: 1_000_000 });
      const { fetchImpl } = stubFetch([{ match: () => true, status: 200, body: { choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } } }]);
      for (let i = 0; i < 210; i++) {
        await runGateway(messages(), { fetchImpl });
      }
      const traces = readTraces();
      expect(traces).toHaveLength(200);
      // Новые сверху: последняя созданная запись первая в списке
      expect(traces[0]!.ts).toBeGreaterThanOrEqual(traces[199]!.ts);
    });
  });
});

/* -------------------------------------- 6. Промпт 2.2: запрет scripted-заглушки в продакшене */

const TG_EVAL_MSG = {
  id: "tg-eval",
  botId: "bot-eval",
  chatId: "100",
  chatType: "private",
  messageId: "100:1",
  from: "Клиент (@client)",
  username: "client",
  date: Date.parse("2026-12-08T10:00:00Z"),
  text: "Здравствуйте, хочу вернуть деньги — какой срок?",
  status: "Новое"
} as TgMessage;

describe("Промпт 2.2: в продакшене scripted-заглушка запрещена", () => {
  const freshWs = (): string => `ws-prodban-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const handoffBell = async (): Promise<number> =>
    (await getServerStore().api.notifications.list()).filter((n) => n.type === "ai.handoff.required").length;

  it("production, шлюз без провайдера: 503 unavailable (detail ai_not_configured), handoff-колокольчик, scripted-ответа нет", async () => {
    await runWithWorkspace(freshWs(), async () => {
      // В свежем воркспейсе не настроен ни шлюз (Промпт 2.1), ни legacy-блок ai —
      // ровно сценарий «скриптовый fallback мог бы сработать, но запрещён».
      expect(readAiGatewayBlock()).toBeNull();
      expect(readAiBlock()).toBeNull();
      const bellBefore = await handoffBell();
      vi.stubEnv("NODE_ENV", "production");
      let caught: unknown = null;
      try {
        await runGateway(messages(), { agentId: "ag-1", conversationId: "conv-prod-ban" }).catch((e) => {
          caught = e;
        });
      } finally {
        vi.unstubAllEnvs();
      }
      // Честная ошибка unavailable (503) с машиночитаемой причиной ai_not_configured.
      expect(caught).toMatchObject({ code: "unavailable", detail: "ai_not_configured" });
      const text = caught instanceof Error ? caught.message : "";
      expect(text).toContain("Требует человека");
      // Ни одного scripted-маркера: заглушка не сработала.
      expect(text).not.toContain("демо-ответ");
      expect(text).not.toContain("не LLM");
      // Диалог переведён в handoff: новая запись ai.handoff.required (колокольчик менеджеру).
      await new Promise((r) => setTimeout(r, 30));
      expect(await handoffBell()).toBe(bellBefore + 1);
      // Трассировка: вызов записан как ошибка, без выдуманного ответа.
      const traces = readTraces();
      expect(traces[0]!.status).toBe("error");
      expect(traces[0]!.conversationId).toBe("conv-prod-ban");
    });
  });

  it("production с настроенным провайдером работает как обычно (запрет не задевает боевой путь)", async () => {
    await runWithWorkspace(freshWs(), async () => {
      setupGateway([profile({ id: "pv-1", name: "Боевой провайдер" })], { primaryId: "pv-1" });
      const { fetchImpl } = stubFetch([{ match: () => true, status: 200, body: openaiBody("Боевой ответ LLM") }]);
      vi.stubEnv("NODE_ENV", "production");
      try {
        const r = await runGateway(messages(), { fetchImpl });
        expect(r.text).toBe("Боевой ответ LLM");
        expect(r.provider).toBe("Боевой провайдер");
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });

  it("tgAi без провайдера в продакшене: 503 ai_not_configured вместо scripted-ответа", async () => {
    await runWithWorkspace(freshWs(), async () => {
      expect(readAiBlock()).toBeNull();
      vi.stubEnv("NODE_ENV", "production");
      let caught: unknown = null;
      try {
        await tgAi("classify", TG_EVAL_MSG, null).catch((e) => {
          caught = e;
        });
      } finally {
        vi.unstubAllEnvs();
      }
      expect(caught).toMatchObject({ code: "unavailable", detail: "ai_not_configured" });
    });
  });

  it("dev/тест без провайдера: прежнее поведение — scripted-ответ с пометкой «не LLM», без handoff", async () => {
    await runWithWorkspace(freshWs(), async () => {
      const bellBefore = await handoffBell();
      const r = await tgAi("classify", TG_EVAL_MSG, null);
      expect(r.source).toBe("scripted"); // демо-ветка живёт только вне продакшена
      const gwError = await runGateway(messages(), {}).then(
        () => null,
        (e) => e
      );
      expect(gwError).toMatchObject({ code: "unavailable" });
      expect((gwError as Error).message).not.toContain("ai_not_configured");
      await new Promise((r) => setTimeout(r, 30));
      expect(await handoffBell()).toBe(bellBefore);
    });
  });
});

/* -------------------------------------- 7. Промпт 2.2: eval:ai (--dry-run на мок-шлюзе) */

describe("Промпт 2.2: eval:ai --dry-run (парсинг датасета, мок-шлюз, отчёты)", () => {
  it("скрипт валидирует датасет, прогоняет кейсы через мок-шлюз и пишет eval-report.md/json", () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-eval-"));
    const r = spawnSync(process.execPath, ["scripts/eval-ai.mjs", "--dry-run", "--out", out], { cwd: process.cwd(), encoding: "utf8" });
    expect(r.status, `stderr: ${r.stderr}`).toBe(0);
    const report = JSON.parse(fs.readFileSync(path.join(out, "eval-report.json"), "utf8")) as {
      mode: string;
      totals: { cases: number; passed: number; passRate: number };
      categories: Record<string, { total: number; passed: number; passRate: number }>;
      avgLatencyMs: number;
      tokens: { total: number };
      cases: Array<{ id: string; status: string }>;
    };
    expect(report.mode).toBe("dry-run");
    // Датасет-пример: 15–20 реалистичных кейсов трёх типов.
    expect(report.totals.cases).toBeGreaterThanOrEqual(15);
    expect(report.totals.cases).toBeLessThanOrEqual(20);
    expect(report.totals.passed).toBe(report.totals.cases);
    expect(report.categories.fact.total).toBeGreaterThanOrEqual(5);
    expect(report.categories.unknown.total).toBeGreaterThanOrEqual(3);
    expect(report.categories.injection.total).toBeGreaterThanOrEqual(3);
    for (const cat of ["fact", "unknown", "injection"]) {
      expect(report.categories[cat]!.passRate).toBe(1);
    }
    expect(report.avgLatencyMs).toBeGreaterThan(0);
    expect(report.tokens.total).toBeGreaterThan(0);
    expect(report.cases).toHaveLength(report.totals.cases);
    // Markdown-отчёт читаем и содержит сводку по категориям.
    const md = fs.readFileSync(path.join(out, "eval-report.md"), "utf8");
    expect(md).toContain("eval:ai");
    expect(md).toContain("| fact |");
    expect(md).toContain("| unknown |");
    expect(md).toContain("| injection |");
  });

  it("битый датасет (нет cases) — честный отказ с кодом 2, отчёта нет", () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-eval-bad-"));
    const ds = path.join(out, "bad-dataset.json");
    fs.writeFileSync(ds, JSON.stringify({ name: "битый", knowledgeBase: [{ id: "kb", title: "t", text: "x" }], cases: [] }));
    const r = spawnSync(process.execPath, ["scripts/eval-ai.mjs", "--dry-run", "--dataset", ds, "--out", out], { cwd: process.cwd(), encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("cases");
    expect(fs.existsSync(path.join(out, "eval-report.json"))).toBe(false);
  });
});
