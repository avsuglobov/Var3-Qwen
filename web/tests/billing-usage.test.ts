import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-billing-usage-"));

import { beforeEach, describe, expect, it, vi } from "vitest";
import { SNAPSHOT_VERSION } from "@/lib/api/local-adapter";
import { SEED_DATA } from "@/lib/mock-data/seed";
import { getServerStore } from "@/lib/server/store";
import { readDayUsage, runGateway } from "@/lib/server/ai/gateway";
import { readUsageBlock, writeCredentials } from "@/lib/server/secrets";
import { readMonthUsage, recordUsage, todayKey, usageSummary, checkUsageThresholds, tariffEnforced, PLAN_LIMITS } from "@/lib/server/billing/usage";
import { usageSettingsView, saveUsageSettings } from "@/lib/server/billing/settings";
import { GET as usageGet, PUT as usagePut } from "@/app/api/billing/usage/route";
import type { AiUsage } from "@/lib/server/ai/provider";

/**
 * Волна 2, Шаг 8: расход и лимиты в клиентском тарифе. Накопитель календарного месяца
 * (по дням), дашборд «Настройки → Тариф и данные» (сутки/месяц/диалоги/лиды/сотрудники
 * против лимитов тарифа free), пороги предупреждений 80% и 100% → колокольчик админа без
 * дублей (usage.threshold), политика при 100% — handoff (диалог менеджеру) или pause
 * (пауза автоответов) — применяется шлюзом до вызова провайдера.
 */

const usage = (over: Partial<AiUsage> = {}): AiUsage => ({ promptTokens: 10, completionTokens: 20, totalTokens: 30, ...over });

const USAGE_DIR = (): string => path.join(process.env.AIWS_DATA_DIR!, "ai-usage");

function clearUsageFiles(): void {
  fs.rmSync(USAGE_DIR(), { recursive: true, force: true });
}

/** Прямая запись накопителя месяца (формат lib/server/billing/usage.ts) — сценарий «лимит почти исчерпан».
    Итоги пишутся и в месяц, и в сегодняшний день (единый источник суток — byDay). */
function writeMonthUsage(part: Partial<{ requests: number; promptTokens: number; completionTokens: number; totalTokens: number }>): void {
  const totals = { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, ...part };
  fs.mkdirSync(USAGE_DIR(), { recursive: true });
  fs.writeFileSync(
    path.join(USAGE_DIR(), "default-month.json"),
    JSON.stringify({ month: todayKey().slice(0, 7), ...totals, byDay: { [todayKey()]: totals } })
  );
}

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.reset();
  await getServerStore().api.data.importJSON(JSON.stringify({ version: SNAPSHOT_VERSION, ...SEED_DATA }));
  writeCredentials({ version: 1, credentials: {} });
  clearUsageFiles();
  // Legacy-блок ai: инъекция providerFactory в шлюзе требует настроенного блока (этап 16).
  writeCredentials({ version: 1, credentials: {}, ai: { provider: "zai", apiKey: "test-key" } });
  vi.restoreAllMocks();
});

describe("волна 2, шаг 8: накопитель календарного месяца", () => {
  it("recordUsage копит месяц и день; чужой месяц в файле обнуляется", () => {
    recordUsage(usage());
    recordUsage(usage({ promptTokens: 5, completionTokens: 15, totalTokens: 20 }));
    const month = readMonthUsage();
    expect(month.month).toBe(todayKey().slice(0, 7));
    expect(month.requests).toBe(2);
    expect(month.promptTokens).toBe(15);
    expect(month.completionTokens).toBe(35);
    expect(month.totalTokens).toBe(50);
    const day = month.byDay[todayKey()];
    expect(day).toMatchObject({ requests: 2, totalTokens: 50 });

    // Файл с чужим месяцем — счётчики начинаются с нуля (смена календарного месяца).
    fs.writeFileSync(path.join(USAGE_DIR(), "default-month.json"), JSON.stringify({ month: "2000-01", requests: 999, byDay: {} }));
    const reset = readMonthUsage();
    expect(reset.month).not.toBe("2000-01");
    expect(reset.requests).toBe(0);
  });

  it("суточный файл шлюза и накопитель месяца пишутся из одного вызова (addUsage шлюза)", async () => {
    await runGateway([], { providerFactory: () => ({ name: "mock", model: "m", complete: async () => "ответ" }) });
    expect(readDayUsage().requests).toBe(1);
    expect(readMonthUsage().requests).toBe(1);
    expect(readMonthUsage().totalTokens).toBeGreaterThan(0);
  });
});

describe("волна 2, шаг 8: дашборд потребления (usageSummary)", () => {
  it("сводка: план free, счётчики из снимка, проценты против лимитов тарифа", async () => {
    recordUsage(usage());
    const summary = await usageSummary();
    expect(summary.plan).toBe("free");
    expect(summary.limits).toEqual(PLAN_LIMITS.free);
    expect(summary.day).toMatchObject({ requests: 1, totalTokens: 30 });
    expect(summary.month.requests).toBe(1);
    // Демо-сид: диалоги, лиды и сотрудники есть — счётчики совпадают со снимком.
    expect(summary.counts.dialogs.requests).toBe(SEED_DATA.CONVERSATIONS.length);
    expect(summary.counts.leads.requests).toBe(SEED_DATA.LEADS.length);
    expect(summary.counts.agents.requests).toBe(SEED_DATA.AGENTS.length);
    expect(summary.counts.agents.percent).toBe(Math.ceil((SEED_DATA.AGENTS.length / PLAN_LIMITS.free.agents) * 100));
    expect(summary.limitReached).toBe(false);
    expect(summary.settings).toEqual({ warnPercent: 80, policy: "handoff" });
  });

  it("100% лимита — limitReached и честная пометка", async () => {
    writeMonthUsage({ requests: PLAN_LIMITS.free.llmRequestsPerDay });
    const summary = await usageSummary();
    expect(summary.limitReached).toBe(true);
    expect(summary.day.percent).toBeGreaterThanOrEqual(100);
  });
});

describe("волна 2, шаг 8: пороги предупреждений без дублей", () => {
  it("80% и 100% → usage.threshold админу; повторный вызов — дублей нет", async () => {
    // 80% от 500 запросов = 400; кладём 401 запрос.
    writeMonthUsage({ requests: 401 });
    await checkUsageThresholds();
    let notes = await getServerStore().api.notifications.list();
    const threshold = notes.filter((n) => n.type === "usage.threshold");
    expect(threshold).toHaveLength(1);
    expect(threshold[0]?.roles).toEqual(["admin"]);
    expect(threshold[0]?.text).toContain("80%");

    // Повторный вызов в те же сутки — дублей нет.
    await checkUsageThresholds();
    notes = await getServerStore().api.notifications.list();
    expect(notes.filter((n) => n.type === "usage.threshold")).toHaveLength(1);
    // Дедуп записан в блоке usage секретов.
    expect(Object.keys(readUsageBlock()?.notified ?? {})).toContain(`${todayKey()}:requests:80`);

    // Достижение 100% — отдельное уведомление с политикой в тексте.
    writeMonthUsage({ requests: PLAN_LIMITS.free.llmRequestsPerDay });
    await checkUsageThresholds();
    notes = await getServerStore().api.notifications.list();
    const all = notes.filter((n) => n.type === "usage.threshold");
    expect(all).toHaveLength(2);
    expect(all.at(-1)?.text).toContain("100%");
    // Ниже порога — уведомлений нет.
    writeMonthUsage({ requests: 10 });
    await checkUsageThresholds();
    notes = await getServerStore().api.notifications.list();
    expect(notes.filter((n) => n.type === "usage.threshold")).toHaveLength(2);
  });
});

describe("волна 2, шаг 8: политика при 100% лимита (шлюз)", () => {
  it("handoff — rate_limit «передан менеджеру»; pause — «автоответы приостановлены»; тестовая инъекция тариф не проходит", async () => {
    writeMonthUsage({ requests: PLAN_LIMITS.free.llmRequestsPerDay });

    saveUsageSettings({ policy: "handoff" });
    await expect(runGateway([{ role: "user", content: "привет" }])).rejects.toMatchObject({ code: "rate_limit", message: expect.stringContaining("передан менеджеру") });

    saveUsageSettings({ policy: "pause" });
    await expect(runGateway([{ role: "user", content: "привет" }])).rejects.toMatchObject({ code: "rate_limit", message: expect.stringContaining("приостановлены") });

    // Инъекция providerFactory (юнит-тесты) идёт мимо тарифного заслона — провайдер отвечает.
    const result = await runGateway([{ role: "user", content: "привет" }], { providerFactory: () => ({ name: "mock", model: "m", complete: async () => "ок" }) });
    expect(result.text).toBe("ок");

    // Лимит не достигнут — тарифный заслон пропускает (exceeded false, политика сохранена).
    clearUsageFiles();
    expect(await tariffEnforced()).toMatchObject({ exceeded: false, policy: "pause" });
  });
});

describe("волна 2, шаг 8: API /api/billing/usage", () => {
  it("GET — сводка и настройки; PUT сохраняет порог и политику с валидацией", async () => {
    const res = await usageGet(new Request("http://x/api/billing/usage"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { plan: string; settings: { warnPercent: number; policy: string }; limits: unknown };
    expect(body.plan).toBe("free");
    expect(body.settings).toEqual({ warnPercent: 80, policy: "handoff" });
    expect(body.limits).toEqual(PLAN_LIMITS.free);

    const saved = await usagePut(new Request("http://x/api/billing/usage", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ warnPercent: 90, policy: "pause" }) }));
    expect(saved.status).toBe(200);
    expect(usageSettingsView()).toEqual({ warnPercent: 90, policy: "pause" });

    const bad = await usagePut(new Request("http://x/api/billing/usage", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ warnPercent: 40 }) }));
    expect(bad.status).toBe(400);
    const badPolicy = await usagePut(new Request("http://x/api/billing/usage", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ policy: "block-everything" }) }));
    expect(badPolicy.status).toBe(400);
  });
});
