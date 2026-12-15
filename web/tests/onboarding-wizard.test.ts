import fs from "node:fs";
import { mkdirSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as getEvents, PUT as putEvents } from "@/app/api/events/route";
import { POST as postKnowledge } from "@/app/api/onboarding/knowledge/route";
import { readEventsBlock } from "@/lib/server/secrets";
import { resetMasterKeyCache } from "@/lib/server/crypto";
import { getServerStore } from "@/lib/server/store";
import { buildChannelRoutingRule, LLM_PRESETS, llmPresetById, splitKnowledgeTheses, widgetEmbedSnippet } from "@/lib/onboarding-wizard";
import { isLocalHostname } from "@/components/system/local-tunnel-hint";
import { buildAgentFromWizard } from "@/lib/selectors/agents";
import { AGENT_TEMPLATES } from "@/lib/agent-templates";

/**
 * Мастер первого запуска (Волна 6, Шаг 22) — юнит-слой: чистые хелперы мастера
 * (lib/onboarding-wizard.ts), маршрут быстрых знаний /api/onboarding/knowledge
 * (файл/текст → тезисы ≤300 в agent.knowledge с лимитом 100) и секрет HMAC-подписи
 * шины событий (PUT /api/events {webhooks:{secret}} — маска в ответе, хранение в secrets-ws).
 * Локальная плашка-туннель — isLocalHostname. Открытый режим: блока auth нет — guardApi
 * пропускает запросы (как в остальных наборах).
 */

const tempDirs: string[] = [];
afterAll(() => {
  for (const d of tempDirs) fs.rmSync(d, { recursive: true, force: true });
});

beforeEach(() => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "aiws-wizard-"));
  tempDirs.push(dir);
  process.env.AIWS_DATA_DIR = dir;
  process.env.AIWS_MASTER_KEY = "cc".repeat(32);
  mkdirSync(dir, { recursive: true });
  resetMasterKeyCache();
  delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
});

const jsonReq = (url: string, method: string, body?: unknown): Request =>
  new Request(url, { method, headers: { "content-type": "application/json" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

describe("чистые хелперы мастера (lib/onboarding-wizard.ts)", () => {
  it("пресеты LLM: пять обязательных (OpenAI, OpenRouter, YandexGPT, GigaChat, Ollama)", () => {
    const ids = LLM_PRESETS.map((p) => p.id);
    expect(ids).toEqual(["openai", "openrouter", "yandexgpt", "gigachat", "ollama"]);
    expect(llmPresetById("yandexgpt")?.protocol).toBe("yandex-gpt");
    expect(llmPresetById("ollama")?.needsKey).toBe(false);
    expect(llmPresetById("нет-такого")).toBeNull();
    for (const p of LLM_PRESETS) {
      expect(p.baseUrl).toMatch(/^https?:\/\//);
      expect(p.model.length).toBeGreaterThan(0);
    }
  });

  it("splitKnowledgeTheses: абзацы → тезисы ≤300, длинный абзац режется по предложениям, пустой текст → []", () => {
    expect(splitKnowledgeTheses("")).toEqual([]);
    expect(splitKnowledgeTheses("   \n  ")).toEqual([]);
    const short = splitKnowledgeTheses("Консультация — 2 000 ₽\nЛаминирование — 3 500 ₽");
    expect(short).toEqual(["Консультация — 2 000 ₽", "Ламинирование — 3 500 ₽"]);
    // длинный абзац без переносов: все тезисы ≤300 и суммарно сохраняют слова
    const words = Array.from({ length: 120 }, (_, i) => `слово${i}`).join(" ");
    const long = splitKnowledgeTheses(words);
    expect(long.length).toBeGreaterThan(1);
    for (const t of long) expect(t.length).toBeLessThanOrEqual(300);
    expect(long.join(" ").split(/\s+/).length).toBe(120);
    // каждое слово целиком (не режется по словам без необходимости)
    expect(long.join(" ")).toContain("слово119");
  });

  it("buildChannelRoutingRule: уникальный id, пустые keywords, уточнения бота/сообщества", () => {
    const rule = buildChannelRoutingRule("telegram", "ag-new-1", { botId: "tgbot-1" }, ["wizard-telegram"]);
    expect(rule).toMatchObject({ id: "wizard-telegram-2", channel: "telegram", agentId: "ag-new-1", botId: "tgbot-1" });
    expect(rule.keywords).toEqual([]);
    const vk = buildChannelRoutingRule("vk", "ag-new-1", { accountId: "210345678" });
    expect(vk.id).toBe("wizard-vk");
    expect(vk.accountId).toBe("210345678");
    const widget = buildChannelRoutingRule("widget", "ag-new-1", {});
    expect(widget.id).toBe("wizard-widget");
    expect(widget.keywords).toEqual([]);
  });

  it("widgetEmbedSnippet: origin без слэша на конце, токен и data-position на месте", () => {
    const snippet = widgetEmbedSnippet("https://site.example/", "wgt-abc");
    expect(snippet).toContain('src="https://site.example/widget.js"');
    expect(snippet).toContain('data-token="wgt-abc"');
    expect(snippet).toContain('data-position="bottom-right"');
    expect(snippet.startsWith("<script")).toBe(true);
  });

  it("isLocalHostname: localhost/127.0.0.1/::1/*.localhost — да; публичный домен — нет", () => {
    expect(isLocalHostname("localhost")).toBe(true);
    expect(isLocalHostname("127.0.0.1")).toBe(true);
    expect(isLocalHostname("[::1]")).toBe(true);
    expect(isLocalHostname("app.localhost")).toBe(true);
    expect(isLocalHostname("example.com")).toBe(false);
    expect(isLocalHostname("tunnel.example.com")).toBe(false);
  });

  it("ролевые шаблоны шага 2: продажи, поддержка, запись на приём, снабжение", () => {
    expect(AGENT_TEMPLATES.map((t) => t.id)).toEqual(["sales-manager", "support-firstline", "booking-admin", "supply-manager"]);
  });
});

describe("POST /api/onboarding/knowledge — файл/текст → тезисы сотрудника", () => {
  /** Сотрудник шага 2: создаётся store-адаптером (создание агентов поднимается в e2e визарда). */
  async function createAgent(): Promise<string> {
    const template = AGENT_TEMPLATES[0];
    const agent = buildAgentFromWizard({ name: template.name, role: template.role, instruction: template.instruction, knowledge: [], channels: [] }, []);
    const created = await getServerStore().api.agents.create(agent);
    return created.id;
  }

  it("вставленный текст → тезисы в agent.knowledge, added/count в ответе", async () => {
    const agentId = await createAgent();
    const form = new FormData();
    form.set("agentId", agentId);
    form.set("text", "Консультация — 2 000 ₽\nЛаминирование — 3 500 ₽\nЧистка — 1 500 ₽");
    const res = await postKnowledge(new Request("http://app.local/api/onboarding/knowledge", { method: "POST", body: form }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { added: number; count: number; truncated: number };
    expect(body.added).toBe(3);
    expect(body.count).toBe(3);
    expect(body.truncated).toBe(0);
    const agent = await getServerStore().api.agents.get(agentId);
    expect(agent?.knowledge).toContain("Ламинирование — 3 500 ₽");
  });

  it("TXT-файл читается как текст; повторный вызов добавляет к существующим тезисам", async () => {
    const agentId = await createAgent();
    const form = new FormData();
    form.set("agentId", agentId);
    form.set("file", new File(["Регламент: отвечает по прайсу.\nСкидки не даёт."], "регламент.txt", { type: "text/plain" }));
    const res = await postKnowledge(new Request("http://app.local/api/onboarding/knowledge", { method: "POST", body: form }));
    const body = (await res.json()) as { added: number; source: string };
    expect(res.status).toBe(200);
    expect(body.added).toBe(2);
    expect(body.source).toBe("регламент.txt");

    const again = new FormData();
    again.set("agentId", agentId);
    again.set("text", "Дополнение: офис в Москве");
    const res2 = await postKnowledge(new Request("http://app.local/api/onboarding/knowledge", { method: "POST", body: again }));
    const body2 = (await res2.json()) as { added: number; count: number };
    expect(body2.added).toBe(1);
    expect(body2.count).toBe(3);
  });

  it("честные отказы: нет сотрудника (404), нет файла и текста (400), бинарный файл (400)", async () => {
    const missing = new FormData();
    missing.set("agentId", "ag-none");
    missing.set("text", "что-то");
    const res404 = await postKnowledge(new Request("http://app.local/api/onboarding/knowledge", { method: "POST", body: missing }));
    expect(res404.status).toBe(404);

    const agentId = await createAgent();
    const empty = new FormData();
    empty.set("agentId", agentId);
    const res400 = await postKnowledge(new Request("http://app.local/api/onboarding/knowledge", { method: "POST", body: empty }));
    expect(res400.status).toBe(400);

    const binary = new FormData();
    binary.set("agentId", agentId);
    binary.set("file", new File(["\u0000\u0001binary"], "скан.png", { type: "image/png" }));
    const resBin = await postKnowledge(new Request("http://app.local/api/onboarding/knowledge", { method: "POST", body: binary }));
    expect(resBin.status).toBe(400);
    const binBody = (await resBin.json()) as { message: string };
    expect(binBody.message).toContain("PDF или текст");
  });

  it("лимит 100 тезисов честный: лишнее не добавляется, truncated>0", async () => {
    const agentId = await createAgent();
    const text = Array.from({ length: 130 }, (_, i) => `Строка прайса ${i + 1}`).join("\n");
    const form = new FormData();
    form.set("agentId", agentId);
    form.set("text", text);
    const res = await postKnowledge(new Request("http://app.local/api/onboarding/knowledge", { method: "POST", body: form }));
    const body = (await res.json()) as { added: number; count: number; truncated: number };
    expect(body.added).toBe(100);
    expect(body.truncated).toBe(30);
    expect(body.count).toBe(100);
    const agent = await getServerStore().api.agents.get(agentId);
    expect(agent?.knowledge.length).toBe(100);
  });
});

describe("секрет HMAC-подписи шины событий (PUT /api/events)", () => {
  it("секрет сохраняется в блок events (secrets-ws), в ответе и GET — только маска", async () => {
    const put = await putEvents(jsonReq("http://app.local/api/events", "PUT", { webhooks: { enabled: true, urls: ["https://example.com/hook"], secret: "bus-hmac-secret-123" } }));
    expect(put.status).toBe(200);
    const putBody = (await put.json()) as { webhooks: { secretMasked?: string; secret?: string } };
    expect(putBody.webhooks.secretMasked).toBeTruthy();
    expect(putBody.webhooks.secretMasked).not.toBe("bus-hmac-secret-123");
    expect(putBody.webhooks.secret).toBeUndefined();
    expect(readEventsBlock()?.webhooks?.secret).toBe("bus-hmac-secret-123");

    const get = await getEvents(jsonReq("http://app.local/api/events", "GET"));
    const getBody = (await get.json()) as { webhooks: { secretMasked: string | null } };
    expect(getBody.webhooks.secretMasked).toBe(putBody.webhooks.secretMasked);
  });

  it("пустой секрет сохраняет прежний; clearSecret убирает", async () => {
    await putEvents(jsonReq("http://app.local/api/events", "PUT", { webhooks: { enabled: true, urls: ["https://example.com/hook"], secret: "первый" } }));
    // пустая строка — «оставить прежний»
    await putEvents(jsonReq("http://app.local/api/events", "PUT", { webhooks: { enabled: true, urls: ["https://example.com/hook"], secret: "" } }));
    expect(readEventsBlock()?.webhooks?.secret).toBe("первый");
    // clearSecret — убрать
    const cleared = await putEvents(jsonReq("http://app.local/api/events", "PUT", { webhooks: { enabled: true, urls: ["https://example.com/hook"], clearSecret: true } }));
    expect(cleared.status).toBe(200);
    expect(readEventsBlock()?.webhooks?.secret).toBeUndefined();
    const get = await getEvents(jsonReq("http://app.local/api/events", "GET"));
    const getBody = (await get.json()) as { webhooks: { secretMasked: string | null } };
    expect(getBody.webhooks.secretMasked).toBeNull();
  });
});
