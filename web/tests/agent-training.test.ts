import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-teach-"));

import { beforeEach, describe, expect, it } from "vitest";
import { SNAPSHOT_VERSION } from "@/lib/api/local-adapter";
import { SEED_DATA } from "@/lib/mock-data/seed";
import { aiReply, buildSystemPrompt } from "@/lib/server/ai/reply";
import { faqEntryOf, MAX_AGENT_KNOWLEDGE } from "@/lib/server/ai/training";
import { POST as teachPost } from "@/app/api/ai/teach/route";
import { getServerStore } from "@/lib/server/store";
import { readCredentials, writeCredentials } from "@/lib/server/secrets";

/**
 * Волна 1, Шаг 3 — обучающий цикл (Correction Loop): POST /api/ai/teach превращает исправление
 * менеджера в тезис «Вопрос: … Ответ: …» в agent.knowledge (FAQ-карточка); тезис попадает в
 * подбор знаний (личные тезисы — всегда в промпте) с цитированием «(источник: «База знаний
 * сотрудника»)»; перепроверка — тест-чат сотрудника (scope "test"). Честные отказы: валидация,
 * неизвестный сотрудник, лимит MAX_AGENT_KNOWLEDGE, дубликат.
 */

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.reset();
  await getServerStore().api.data.importJSON(JSON.stringify({ version: SNAPSHOT_VERSION, ...SEED_DATA }));
});

const teach = (body: unknown): Promise<Response> =>
  teachPost(new Request("http://x/api/ai/teach", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));

describe("волна 1, шаг 3: POST /api/ai/teach — FAQ-карточка в знаниях сотрудника", () => {
  it("успешное обучение: тезис «Вопрос … Ответ …» добавлен в agent.knowledge, ответ честный", async () => {
    const res = await teach({ agentId: "ag-support", question: "Как оформить возврат?", answer: "Возврат оформляется в кабинете: Диалоги → счет → кнопка «Возврат»." });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; entry: string; count: number; duplicate: boolean };
    expect(body.ok).toBe(true);
    expect(body.duplicate).toBe(false);
    expect(body.entry).toBe("Вопрос: Как оформить возврат? Ответ: Возврат оформляется в кабинете: Диалоги → счет → кнопка «Возврат».");
    expect(body.count).toBeGreaterThanOrEqual(1);
    const agent = await getServerStore().api.agents.get("ag-support");
    expect(agent?.knowledge).toContain(body.entry);
  });

  it("faqEntryOf и дубликат: повторное обучение того же вопроса не создаёт вторую запись", async () => {
    expect(faqEntryOf("  Вопрос?  ", " Ответ ")).toBe("Вопрос: Вопрос? Ответ: Ответ");
    const first = await teach({ agentId: "ag-sales", question: "Есть скидка?", answer: "Скидка согласуется с менеджером." });
    expect(first.status).toBe(200);
    const second = await teach({ agentId: "ag-sales", question: "Есть скидка?", answer: "Скидка согласуется с менеджером." });
    expect(second.status).toBe(200);
    const body = (await second.json()) as { duplicate: boolean; count: number };
    expect(body.duplicate).toBe(true);
    const agent = await getServerStore().api.agents.get("ag-sales");
    expect(agent?.knowledge.filter((k) => k === "Вопрос: Есть скидка? Ответ: Скидка согласуется с менеджером.")).toHaveLength(1);
  });

  it("честные отказы: пустые поля, неизвестный сотрудник, тезис длиннее 300 знаков", async () => {
    expect((await teach({ agentId: "ag-sales", question: "  ", answer: "ответ" })).status).toBe(400);
    expect((await teach({ agentId: "ag-sales", question: "вопрос", answer: "" })).status).toBe(400);
    expect((await teach({ agentId: "ag-sales", question: "вопрос" })).status).toBe(400);
    expect((await teach({ agentId: "ag-nope", question: "вопрос", answer: "ответ" })).status).toBe(404);
    // Тезис «Вопрос … Ответ …» = 316 знаков (>300) — граница text(300) схемы agentSchema.
    const long = "а".repeat(150);
    const over = await teach({ agentId: "ag-sales", question: long, answer: long });
    expect(over.status).toBe(400);
    const body = (await over.json()) as { message?: string };
    expect(body.message).toContain("300 знаков");
  });

  it("лимит знаний: MAX_AGENT_KNOWLEDGE тезисов — честный отказ вместо бесконечного промпта", async () => {
    const store = getServerStore().api;
    await store.agents.update("ag-hr", { knowledge: Array.from({ length: MAX_AGENT_KNOWLEDGE }, (_, i) => `Тезис ${i + 1}`) });
    const res = await teach({ agentId: "ag-hr", question: "Ещё вопрос?", answer: "Ещё ответ." });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { message?: string };
    expect(body.message).toContain(`${MAX_AGENT_KNOWLEDGE} тезисов`);
    const agent = await store.agents.get("ag-hr");
    expect(agent?.knowledge).toHaveLength(MAX_AGENT_KNOWLEDGE);
  });
});

describe("волна 1, шаг 3: обученный тезис попадает в ответы сотрудника", () => {
  it("buildSystemPrompt: FAQ-тезис в промпте с цитированием «База знаний сотрудника»", () => {
    const entry = faqEntryOf("Какой SLA?", "Ответ в течение 30 минут.");
    const prompt = buildSystemPrompt({ name: "AI-Поддержка", instruction: "Отвечать по базе знаний.", knowledge: [entry] }, "dialog", [
      { sourceId: "agent:1", title: "База знаний сотрудника", text: entry }
    ]);
    expect(prompt).toContain(`1. ${entry} (источник: «База знаний сотрудника»)`);
    expect(prompt).toContain("(источник: «Название документа»)");
  });

  it("aiReply scope test: обученный тезис уходит в промпт и в трассировку (агент:<n>)", async () => {
    const store = getServerStore().api;
    await store.agents.update("ag-support", { knowledge: ["Вопрос: Какой SLA? Ответ: До 30 минут."] });
    const file = readCredentials();
    file.ai = { provider: "zai", model: "glm-4.6" };
    writeCredentials(file);
    let system = "";
    const r = await aiReply(
      { scope: "test", agentId: "ag-support", message: "какой SLA?" },
      {
        providerFactory: () => ({
          name: "stub",
          model: "glm-4.6",
          complete: async (msgs) => {
            system = (msgs[0]?.content as string) ?? "";
            return "SLA: до 30 минут (источник: «База знаний сотрудника»)";
          }
        })
      }
    );
    expect(r.text).toContain("источник");
    expect(system).toContain("Вопрос: Какой SLA? Ответ: До 30 минут.");
    expect(system).toContain("(источник: «База знаний сотрудника»)");
    const { readTraces } = await import("@/lib/server/ai/gateway");
    const last = readTraces()[0]!;
    expect(last.agentId).toBe("ag-support");
    expect(last.sourceIds).toContain("agent:1");
    delete file.ai;
    writeCredentials(file);
  });
});
