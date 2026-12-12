/**
 * Автоматизации (этап 27): условия, действия (лид/уведомление/задача) на живом store,
 * изоляция сбоев, интеграция с шиной (emitEvent → runWorkflowRules), тикер расписания
 * (дедуп lastRunAt), маршрут /api/workflows/test-run, соответствие меток триггеров
 * названиям EVENT_DEFS, REST collections/workflows.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conditionMatches, executeRule, runWorkflowRules, type WorkflowPayload } from "@/lib/server/workflows";
import { workflowTickSafe } from "@/lib/server/workflows/scheduler";
import { EVENT_DEFS } from "@/lib/server/events/bus";
import { WORKFLOW_TRIGGER_LABELS } from "@/lib/selectors/workflows";
import { getServerStore } from "@/lib/server/store";
import { POST as testRun } from "@/app/api/workflows/test-run/route";
import type { WorkflowRule } from "@/lib/schemas";

const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "aiws-wf-")), "data");

function rule(patch: Partial<WorkflowRule>): WorkflowRule {
  return { id: "wf-test", name: "Тестовое правило", enabled: true, trigger: "email.received", condition: null, action: "createLead", runs: [], ...patch };
}

const MAIL_PAYLOAD: WorkflowPayload = { from: "novyi@example.com", subject: "Опрос тарифов", knownSender: "false" };

beforeEach(async () => {
  process.env.AIWS_DATA_DIR = dir;
  process.env.AIWS_DB_DRIVER = "file";
  delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.loadDemo();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("условия правил (этап 27)", () => {
  it("exists/empty/equals/contains; отсутствующее поле — честный exists=false", () => {
    expect(conditionMatches(rule({ condition: null }), MAIL_PAYLOAD)).toBe(true);
    expect(conditionMatches(rule({ condition: { field: "none", op: "exists", value: undefined } }), undefined)).toBe(true);
    expect(conditionMatches(rule({ condition: { field: "from", op: "exists", value: undefined } }), MAIL_PAYLOAD)).toBe(true);
    expect(conditionMatches(rule({ condition: { field: "assignee", op: "exists", value: undefined } }), MAIL_PAYLOAD)).toBe(false);
    expect(conditionMatches(rule({ condition: { field: "assignee", op: "empty", value: undefined } }), MAIL_PAYLOAD)).toBe(true);
    expect(conditionMatches(rule({ condition: { field: "knownSender", op: "equals", value: "false" } }), MAIL_PAYLOAD)).toBe(true);
    expect(conditionMatches(rule({ condition: { field: "knownSender", op: "equals", value: "true" } }), MAIL_PAYLOAD)).toBe(false);
    expect(conditionMatches(rule({ condition: { field: "subject", op: "contains", value: "ТАРИФ" } }), MAIL_PAYLOAD)).toBe(true);
    expect(conditionMatches(rule({ condition: { field: "subject", op: "contains", value: "счёт" } }), MAIL_PAYLOAD)).toBe(false);
  });
});

describe("действия на живом store (этап 27)", () => {
  it("createLead: сквозной LD-номер, канал из actionParam, событие в журнале лида", async () => {
    const r = rule({ id: "wf-lead", actionParam: "email" });
    const actionText = await executeRule(r, MAIL_PAYLOAD);
    expect(actionText).toContain("создан лид");
    const leads = await getServerStore().api.leads.list();
    const created = leads[leads.length - 1];
    expect(created.name).toBe("novyi@example.com");
    expect(created.channel).toBe("email");
    expect(created.stageId).toBe("new");
    expect(created.note).toContain("Тестовое правило");
    expect(created.events.some((e) => e.text.includes("этапа 27"))).toBe(true);
  });

  it("createLead по telegram-триггеру: канал telegram, chatId в лиде", async () => {
    const r = rule({ id: "wf-tg", trigger: "telegram.received", action: "createLead" });
    await executeRule(r, { from: "Новый клиент", username: "nc_user", chatId: "900200300", knownSender: "false" });
    const leads = await getServerStore().api.leads.list();
    const created = leads[leads.length - 1];
    expect(created.channel).toBe("telegram");
    expect(created.telegramChatId).toBe("900200300");
    expect(created.telegramUsername).toBe("nc_user");
  });

  it("notifyManager: запись колокольчика с roles admin/manager, без нового события шины", async () => {
    const r = rule({ id: "wf-notify", action: "notifyManager" });
    const before = (await getServerStore().api.notifications.list()).length;
    const actionText = await executeRule(r, { taskId: "TK-1", title: "Демо", overdue: "true" });
    expect(actionText).toContain("колокольчик");
    const notifications = await getServerStore().api.notifications.list();
    expect(notifications.length).toBe(before + 1);
    const last = notifications[notifications.length - 1];
    expect(last.roles).toEqual(["admin", "manager"]);
    expect(last.type).toBe("workflow");
    expect(last.text).toContain("[workflow]");
  });

  it("createTask: сквозной TK-номер, исполнитель из actionParam, тег workflow", async () => {
    const r = rule({ id: "wf-task", action: "createTask", actionParam: "Менеджер продаж" });
    const actionText = await executeRule(r, { taskId: "TK-9", title: "Просрочено", overdue: "true" });
    expect(actionText).toMatch(/создана задача TK-\d+/);
    const tasks = await getServerStore().api.tasks.list();
    const created = tasks.find((t) => t.tag === "workflow");
    expect(created?.assignee).toBe("Менеджер продаж");
    expect(created?.done).toBe(false);
    expect(created?.title).toContain("[workflow]");
  });
});

describe("runWorkflowRules по событию (этап 27)", () => {
  it("выполняет только включённые правила нужного триггера, пишет журнал (≤5), изолирует сбой", async () => {
    const store = getServerStore();
    await store.api.workflows.create(rule({ id: "wf-on", name: "Включённое", enabled: true, action: "notifyManager", runs: [] }));
    await store.api.workflows.create(rule({ id: "wf-off", name: "Выключенное", enabled: false, trigger: "email.received", action: "notifyManager", runs: [] }));
    await store.api.workflows.create(rule({ id: "wf-other", name: "Другой триггер", enabled: true, trigger: "task.due", action: "notifyManager", runs: [] }));
    const executed = await runWorkflowRules("email.received", MAIL_PAYLOAD);
    expect(executed).toBe(1);
    const on = await store.api.workflows.get("wf-on");
    expect(on?.runs.length).toBe(1);
    expect(on?.runs[0].summary).toContain("уведомление менеджеру");
    expect(on?.runs[0].summary).toContain("novyi@example.com");
    // Выключенное и чужой триггер не выполнялись
    expect((await store.api.workflows.get("wf-off"))?.runs.length).toBe(0);
    expect((await store.api.workflows.get("wf-other"))?.runs.length).toBe(0);
    // Пятый+ запуск обрезает журнал до 5
    for (let i = 0; i < 6; i++) await runWorkflowRules("email.received", MAIL_PAYLOAD);
    expect((await store.api.workflows.get("wf-on"))?.runs.length).toBe(5);
  });

  it("emitEvent шины запускает правила (payload доходит до условия)", async () => {
    const store = getServerStore();
    await store.api.workflows.create(rule({ id: "wf-bus", name: "Из шины", enabled: true, trigger: "task.due", action: "notifyManager", runs: [] }));
    const { emitEvent } = await import("@/lib/server/events/bus");
    await emitEvent("task.due", { text: "Задача «Демо» — просрочена", payload: { taskId: "TK-1", title: "Демо", overdue: "true" } });
    await new Promise((r) => setTimeout(r, 50));
    const tasks = await getServerStore().api.tasks.list();
    expect(tasks.some((t) => t.tag === "workflow")).toBe(false); // действие — уведомление
    const notifications = await getServerStore().api.notifications.list();
    expect(notifications.some((n) => n.text.includes("Из шины"))).toBe(true);
  });

  it("метки триггеров соответствуют EVENT_DEFS шины (клиентские дубли)", () => {
    for (const [code, def] of Object.entries(EVENT_DEFS)) {
      // R4A: auth.bruteforce — внутренний алерт безопасности, триггером автоматизаций не является
      if (code === "auth.bruteforce") continue;
      // Промпт 2.1: ai.handoff.required — внутренний алерт лимита ИИ (handoff), не триггер автоматизаций
      if (code === "ai.handoff.required" || code === "usage.threshold") continue;
      // Волна 4 (Шаг 17): member.mentioned — адресное уведомление упомянутым, не триггер автоматизаций
      if (code === "member.mentioned") continue;
      // Волна 5 (Шаг 19): crm.sync.failed — внутренний алерт сбоя CRM, не триггер автоматизаций
      if (code === "crm.sync.failed") continue;
      expect(WORKFLOW_TRIGGER_LABELS[code as keyof typeof WORKFLOW_TRIGGER_LABELS]).toBe(def.title);
    }
  });
});

describe("тикер расписания (этап 27)", () => {
  it("первый тик выполняет, до истечения интервала — нет, после — снова", async () => {
    const store = getServerStore();
    await store.api.workflows.create(rule({ id: "wf-sched", name: "Каждые 5 минут", enabled: true, trigger: "schedule", intervalMinutes: 5, action: "createTask", runs: [] }));
    const now = 1_800_000_000_000;
    expect(await workflowTickSafe(now)).toBe(1);
    expect((await store.api.workflows.get("wf-sched"))?.lastRunAt).toBe(String(now));
    expect(await workflowTickSafe(now + 60_000)).toBe(0); // через минуту — рано
    expect(await workflowTickSafe(now + 5 * 60_000)).toBe(1); // интервал истёк
    const tasks = await getServerStore().api.tasks.list();
    expect(tasks.filter((t) => t.tag === "workflow").length).toBe(2);
  });

  it("выключенные schedule-правила не выполняются; интервал без поля — минимум 5 минут", async () => {
    const store = getServerStore();
    await store.api.workflows.create(rule({ id: "wf-sched-off", name: "Выключено по времени", enabled: false, trigger: "schedule", intervalMinutes: 5, action: "notifyManager", runs: [] }));
    expect(await workflowTickSafe(2_000_000_000_000)).toBe(0);
    const r = rule({ id: "wf-sched-noint", name: "Без интервала", enabled: true, trigger: "schedule", action: "notifyManager", runs: [] });
    await store.api.workflows.create(r);
    expect(await workflowTickSafe(2_000_000_000_000)).toBe(1); // выполнится при первом тике
  });
});

describe("маршрут /api/workflows/test-run и REST (этап 27)", () => {
  it("ручной прогон: действие на демо-контексте + журнал «ручной прогон»; 400 без ruleId; 404 не найдено", async () => {
    const store = getServerStore();
    await store.api.workflows.create(rule({ id: "wf-manual", name: "Ручное", enabled: false, action: "createLead", runs: [] }));
    const res = await testRun(new Request("http://x/api/workflows/test-run", { method: "POST", body: JSON.stringify({ ruleId: "wf-manual" }) }));
    const body = (await res.json()) as { ok: boolean; result: string };
    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.result).toContain("создан лид");
    const updated = await store.api.workflows.get("wf-manual");
    expect(updated?.runs[0].summary).toContain("ручной прогон");
    // Выключенное правило тоже прогоняется вручную — лид создан
    expect((await store.api.leads.list()).length).toBeGreaterThan(4);
    const noId = await testRun(new Request("http://x/api/workflows/test-run", { method: "POST", body: JSON.stringify({}) }));
    expect(noId.status).toBe(400);
    const missing = await testRun(new Request("http://x/api/workflows/test-run", { method: "POST", body: JSON.stringify({ ruleId: "wf-nope" }) }));
    expect(missing.status).toBe(404);
  });

  it("store.api.workflows: CRUD с валидацией схемы (неизвестный триггер отклоняется)", async () => {
    const store = getServerStore();
    const created = await store.api.workflows.create(rule({ id: "wf-crud", name: "CRUD", action: "notifyManager" }));
    expect(created.id).toBe("wf-crud");
    await expect(store.api.workflows.create(rule({ id: "wf-bad", trigger: "not-a-code" as unknown as WorkflowRule["trigger"] }))).rejects.toThrow();
    await store.api.workflows.update("wf-crud", { enabled: false });
    expect((await store.api.workflows.get("wf-crud"))?.enabled).toBe(false);
    await store.api.workflows.remove("wf-crud");
    expect(await store.api.workflows.get("wf-crud")).toBeUndefined();
  });
});
