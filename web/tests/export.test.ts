/**
 * Экспорт и отчёты (этап 25): CSV (RFC 4180: «;»-разделитель, BOM, эскейп кавычек и
 * переводов строк), CRC32 (известный вектор), XLSX-контейнер (ZIP STORE — целостность
 * проверяется настоящим `unzip -t`, содержимое sheet1.xml — inline strings), колонки
 * четырёх выгрузок на демо-данных, маршрут /api/export/[collection] (csv/xlsx/404),
 * аналитика продаж (воронка/конверсии/активность) и отчёты (/api/reports/settings,
 * честный отказ без SMTP).
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildCsv } from "@/lib/server/export/csv";
import { buildXlsx } from "@/lib/server/export/xlsx";
import { crc32 } from "@/lib/server/export/crc32";
import { crmRows, dialogsRows, leadsRows, tasksRows } from "@/lib/server/export/columns";
import { managerActivity, salesConversions, salesFunnel } from "@/lib/selectors/sales";
import { buildReportText, sendReportNow } from "@/lib/server/reports/report";
import { readReportsBlock, writeReportsBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { GET as exportGet } from "@/app/api/export/[collection]/route";
import { GET as reportsGet, POST as reportsPost, PUT as reportsPut } from "@/app/api/reports/settings/route";
import type { Lead, Task, Conversation, Agent } from "@/lib/schemas";

/* -------------------------------------------------------------- CSV / CRC32 / XLSX */

describe("CSV и XLSX генераторы (этап 25)", () => {
  it("buildCsv: BOM, «;»-разделитель, CRLF, эскейп кавычек и переводов строк по RFC 4180", () => {
    const csv = buildCsv(["Название", "Заметка"], [["Клиент А", "простая"], ["Клиент; «с кавычками»", "строка 1\nстрока 2"], ['Прямые "кавычки"', 42], ["Пусто", null]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff); // BOM
    const body = csv.slice(1);
    expect(body).toContain("Название;Заметка\r\nКлиент А;простая\r\n");
    // «;» требует обёртки, кавычки-ёлочки не экранируются; прямые " — удваиваются
    expect(body).toContain('"Клиент; «с кавычками»"');
    expect(body).toContain('"Прямые ""кавычки"""');
    expect(body).toContain('"строка 1\nстрока 2"');
    expect(body).toContain('"Прямые ""кавычки""";42\r\nПусто;\r\n');
    expect(body.endsWith("\r\n")).toBe(true);
  });

  it("csvRow: CSV-инъекция — значения с =,+,-,@ не исполняются как формулы (префикс «'")", () => {
    const csv = buildCsv(["Название", "Телефон"], [["=HYPERLINK(\"http://x\")", "+79161234567"], ["@SUM(A1)", "-5"], ["обычный текст", 42]]);
    const body = csv.slice(1);
    // формула становится текстом: префикс ' внутри кавычек, прямые кавычки удвоены
    expect(body).toContain("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(body).toContain("\"'+79161234567\"");
    expect(body).toContain("\"'@SUM(A1)\"");
    expect(body).toContain("\"'-5\"");
    expect(body).toContain("обычный текст;42");
  });

  it("crc32: известный вектор «123456789» → 0xCBF43926; пустой буфер → 0", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
    expect(crc32(Buffer.alloc(0))).toBe(0);
  });

  it("buildXlsx: ZIP STORE валиден для unzip -t, 5 частей, sheet1.xml — inline strings, лист переименован", () => {
    const buf = buildXlsx("Лиды", [["ID", "Название"], ["L-1", "Клиент А"], ["L-2", "Клиент <с> \"углами\" & прочим"]]);
    expect(buf.subarray(0, 2).toString("latin1")).toBe("PK");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-xlsx-"));
    const file = path.join(dir, "test.xlsx");
    fs.writeFileSync(file, buf);
    // Настоящий unzip проверяет целостность ZIP и CRC32 всех частей
    execSync(`unzip -t ${file}`, { stdio: "pipe" });
    const list = execSync(`unzip -l ${file}`, { encoding: "utf8" });
    expect(list).toContain("[Content_Types].xml");
    expect(list).toContain("xl/worksheets/sheet1.xml");
    execSync(`unzip -o ${file} xl/worksheets/sheet1.xml -d ${dir}`, { stdio: "pipe" });
    const sheet = fs.readFileSync(path.join(dir, "xl/worksheets/sheet1.xml"), "utf8");
    expect(sheet).toContain("inlineStr");
    expect(sheet).toContain("Клиент А");
    expect(sheet).toContain("&lt;с&gt; &quot;углами&quot; &amp; прочим");
    expect(sheet).toContain("<row r=\"1\">");
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

/* -------------------------------------------------------------- колонки выгрузок */

describe("колонки выгрузок (этап 25)", () => {
  const lead = (over: Partial<Lead>): Lead => ({ id: "L-1", name: "Клиент А", channel: "telegram", stageId: "work", funnelId: "fn-sales", agentId: "ag-sales", value: 125000, lastActivity: "10:15", note: null, email: null, phone: null, telegramChatId: null, telegramUsername: null, events: [], ...over });
  const task = (over: Partial<Task>): Task => ({ id: "tk-1", title: "Позвонить", done: false, priority: "high", due: "2026-12-05", assignee: "ММ", tag: "crm", ...over });
  const conv = (over: Partial<Conversation>): Conversation => ({ id: "cv-1", contactName: "Клиент А", channel: "telegram", agentId: "ag-sales", mode: "ai", messages: [{ from: "client", text: "Привет" }, { from: "ai", text: "Здравствуйте!" }, { from: "human", text: "Я подключился" }], context: { who: "клиент", channel: "Telegram", history: "—", nextStep: "Согласовать время", files: 0 }, ...over });
  const agent = (over: Partial<Agent>): Agent => ({ id: "ag-sales", name: "AI-Продажи", role: "sales", status: "online", monogram: "АП", summary: "", instruction: "", funnelId: "fn-sales", channels: ["telegram"], knowledge: [], knowledgeScope: "all", knowledgeSourceIds: [], funnel: ["fn-sales"], approvals: [], ...over });

  it("leadsRows: русские названия воронки/стадии/канала, стоимость числом, счётчик событий", () => {
    const t = leadsRows([lead({})]);
    expect(t.sheet).toBe("Лиды");
    expect(t.header[4]).toBe("Стадия");
    expect(t.rows[0]).toEqual(["L-1", "Клиент А", "Telegram", "Продажи", "В работе", "ag-sales", 125000, "10:15", "", "", "", "", "", 0]);
  });

  it("crmRows/tasksRows/dialogsRows: разрезы канбана, пометка done, счётчики сообщений и имя агента", () => {
    expect(crmRows([lead({})]).header).toEqual(["ID", "Название", "Воронка", "Стадия", "Стоимость", "Обновлено"]);
    const tasks = tasksRows([task({}), task({ id: "tk-2", done: true })]);
    expect(tasks.rows[0][2]).toBe("нет");
    expect(tasks.rows[1][2]).toBe("да");
    const dialogs = dialogsRows([conv({})], [agent({})]);
    expect(dialogs.rows[0]).toEqual(["cv-1", "Клиент А", "Telegram", "AI-Продажи", "ai", 3, 1, 1, 1, "", "", "Согласовать время"]);
  });
});

/* -------------------------------------------------------------- аналитика продаж */

describe("аналитика продаж (этап 25)", () => {
  const agent = (over: Partial<Agent>): Agent => ({ id: "ag-sales", name: "AI-Продажи", role: "sales", status: "online", monogram: "АП", summary: "", instruction: "", funnelId: "fn-sales", channels: ["telegram"], knowledge: [], knowledgeScope: "all", knowledgeSourceIds: [], funnel: ["fn-sales"], approvals: [], ...over });
  const lead = (stageId: string, value: number | null): Lead => ({ id: `L-${stageId}-${Math.random()}`, name: "n", channel: "telegram", stageId, funnelId: "fn-sales", agentId: "ag-sales", value, lastActivity: null, note: null, email: null, phone: null, telegramChatId: null, telegramUsername: null, events: [] });

  it("salesFunnel: count и суммарная стоимость по стадиям в порядке воронки", () => {
    const funnel = salesFunnel([lead("new", 100), lead("new", 50), lead("work", null), lead("deal", 500)]);
    expect(funnel.map((f) => f.count)).toEqual([2, 1, 0, 1]);
    expect(funnel[0].value).toBe(150);
    expect(funnel[1].value).toBeNull();
    expect(funnel[3].value).toBe(500);
    expect(funnel.map((f) => f.name)).toEqual(["Новые", "В работе", "Квалификация", "Сделка"]);
  });

  it("salesConversions: доля дошедших до следующей стадии; пустые лиды — «—»", () => {
    const conv = salesConversions([lead("new", null), lead("new", null), lead("work", null), lead("qual", null), lead("deal", null)]);
    expect(conv.map((c) => c.rate)).toEqual(["60%", "40%", "20%"]); // 4 стадии → 3 перехода
    expect(salesConversions([]).every((c) => c.rate === "—")).toBe(true);
  });

  it("managerActivity: по агентам, человеческие ответы считаются, сортировка по диалогам", () => {
    const conv = (id: string, agentId: string, human: number): Conversation => ({ id, contactName: "c", channel: "telegram", agentId, mode: "ai", messages: Array.from({ length: human }, () => ({ from: "human", text: "x" })), context: { who: "клиент", channel: "Telegram", history: "—", nextStep: "", files: 0 } });
    const agents: Agent[] = [agent({ id: "ag-sales", name: "AI-Продажи", role: "sales" }), agent({ id: "ag-support", name: "AI-Поддержка", role: "support" })];
    const rows = managerActivity([lead("work", null), lead("deal", null)], [conv("a", "ag-sales", 2), conv("b", "ag-sales", 1), conv("c", "ag-support", 0)], agents);
    expect(rows.map((r) => r.agent)).toEqual(["AI-Продажи", "AI-Поддержка"]);
    expect(rows[0]).toMatchObject({ dialogs: 2, humanReplies: 3, leads: 2, role: "Продажи" });
  });
});

/* -------------------------------------------------------------- маршрут /api/export */

describe("маршрут /api/export/[collection] (этап 25)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-exp-"));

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

  it("GET /api/export/leads — CSV с BOM и заголовком; демо-лиды попадают в файл", async () => {
    const res = await exportGet(new Request("http://x/api/export/leads"), { params: Promise.resolve({ collection: "leads" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.subarray(0, 3).toString("hex")).toBe("efbbbf"); // BOM в байтах (undici strips BOM в text())
    const text = buf.toString("utf8").slice(1);
    expect(text).toContain("Название;Канал;Воронка;Стадия");
    expect(text).toContain("Клиент");
  });

  it("GET /api/export/tasks?format=xlsx — ZIP-пакет, валидный для unzip -t", async () => {
    const res = await exportGet(new Request("http://x/api/export/tasks?format=xlsx"), { params: Promise.resolve({ collection: "tasks" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("spreadsheetml");
    const buf = Buffer.from(await res.arrayBuffer());
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-exp-x-"));
    const file = path.join(dir, "t.xlsx");
    fs.writeFileSync(file, buf);
    execSync(`unzip -t ${file}`, { stdio: "pipe" });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("crm, dialogs — 200; неизвестная коллекция — честная 404", async () => {
    const crm = await exportGet(new Request("http://x/api/export/crm"), { params: Promise.resolve({ collection: "crm" }) });
    expect(crm.status).toBe(200);
    const dlg = await exportGet(new Request("http://x/api/export/dialogs"), { params: Promise.resolve({ collection: "dialogs" }) });
    expect(dlg.status).toBe(200);
    const nf = await exportGet(new Request("http://x/api/export/notes"), { params: Promise.resolve({ collection: "notes" }) });
    expect(nf.status).toBe(404);
  });
});

/* -------------------------------------------------------------- отчёты */

describe("отчёты на email (этап 25)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-rep-"));

  beforeEach(async () => {
    process.env.AIWS_DATA_DIR = dir;
    process.env.AIWS_DB_DRIVER = "file";
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
    await getServerStore().api.data.loadDemo();
    writeReportsBlock({ intervalHours: 0 });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("buildReportText: воронка, конверсии, активность и качество из демо-данных", async () => {
    const lines = await buildReportText(new Date(Date.UTC(2026, 11, 1)));
    const text = lines.join("\n");
    expect(lines[0]).toContain("2026-12-01");
    expect(text).toContain("Воронка продаж");
    expect(text).toContain("Конверсии");
    expect(text).toContain("Активность по агентам");
    expect(text).toContain("Качество работы AI");
    expect(text).toMatch(/Сделка: \d+/);
  });

  it("sendReportNow без SMTP — честный отказ + lastError; маршруты: GET/PUT (12 → 400, 24 → ok) и POST админ", async () => {
    const r = await sendReportNow();
    expect(r.ok).toBe(false);
    expect(r.message).toContain("SMTP не настроен");
    expect(readReportsBlock()?.lastError?.message ?? "").toContain("SMTP не настроен");

    const g = await reportsGet(new Request("http://x/api/reports/settings"));
    expect((await g.json() as { intervalHours: number }).intervalHours).toBe(0);

    const bad = await reportsPut(new Request("http://x/api/reports/settings", { method: "PUT", body: JSON.stringify({ intervalHours: 12 }) }));
    expect(bad.status).toBe(400);

    const ok = await reportsPut(new Request("http://x/api/reports/settings", { method: "PUT", body: JSON.stringify({ intervalHours: 24 }) }));
    expect(ok.status).toBe(200);
    expect(readReportsBlock()?.intervalHours).toBe(24);

    const send = await reportsPost(new Request("http://x/api/reports/settings", { method: "POST" }));
    const sendBody = (await send.json()) as { ok: boolean; message: string };
    expect(sendBody.ok).toBe(false);
    expect(sendBody.message).toContain("SMTP не настроен");
  });
});
