/**
 * Полнотекстовый поиск и AI-саммари документов (этап 26): сбор поисковых документов из
 * снимка, памятный бэкенд (подстрока, AND-токены, сниппет [[ ]]), настоящий FTS5-бэкенд
 * SQLite-драйвера (better-sqlite3 во временном каталоге), стартовая перестройка и
 * debounce-синхронизация после мутаций, маршрут /api/search, извлечение текста вложения,
 * /api/ai/doc-summary (scripted-fallback без блока ai — честная пометка источника).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectDocs, createMemoryBackend, parseDbSnapshot, queryTokens, snippetAround, type SearchBackend } from "@/lib/server/search";
import { createSqliteDriver } from "@/lib/server/storage/sqlite-driver";
import { createFileDriver } from "@/lib/server/storage/file-driver";
import { extractAttachmentText } from "@/lib/server/ai/doc-text";
import { SEED_DATA } from "@/lib/mock-data/seed";
import type { DbSnapshot } from "@/lib/schemas";
import { getServerStore } from "@/lib/server/store";
import { GET as searchGet } from "@/app/api/search/route";
import { POST as docSummaryPost } from "@/app/api/ai/doc-summary/route";

describe("поисковые документы из снимка (этап 26)", () => {
  it("collectDocs: диалоги+вложения, лиды, задачи, письма, документы — типы, разделы, подписи", () => {
    const docs = collectDocs(SEED_DATA);
    const types = new Set(docs.map((d) => d.type));
    // В демо-сиде письма появляются после этапа 21 — mail в типах только если они в сиде
    expect(types.has("mail")).toBe(SEED_DATA.EMAILS.length > 0);
    for (const t of ["dialog", "lead", "task", "document"] as const) expect(types.has(t)).toBe(true);
    for (const d of docs) {
      expect(d.section.length).toBeGreaterThan(0);
      expect(d.typeLabel.length).toBeGreaterThan(0);
      expect(d.title.length).toBeGreaterThan(0);
    }
    const lead = docs.find((d) => d.type === "lead")!;
    expect(lead.section).toBe("/crm");
    expect(lead.body).toContain("Клиент");
    // События лида индексируются (история в теле)
    expect(docs.filter((d) => d.type === "dialog").length).toBe(SEED_DATA.CONVERSATIONS.length);
  });

  it("queryTokens: кириллица/латиница/цифры ≥2 символов, короткие и мусор отбрасываются", () => {
    expect(queryTokens("тарифы для Клиента А")).toContain("тарифы");
    expect(queryTokens("Ab")).toEqual(["ab"]);
    expect(queryTokens("а б я .,")).toEqual([]);
  });

  it("snippetAround: маркеры [[ ]], эллипсисы у границ", () => {
    const s = snippetAround("Встречаемся утром, обсудим тарифы и условия", "тарифы");
    expect(s).toContain("[[тарифы]]");
    expect(snippetAround("абв тарги деф", "тарги")).not.toContain("…");
    expect(snippetAround(`хвост длинный тарифы ${"y".repeat(70)}`, "тарифы")).toContain("…");
  });
});

describe("памятный бэкенд (файловый драйвер, этап 26)", () => {
  const backend = createMemoryBackend();
  backend.replaceAll(collectDocs(SEED_DATA));

  it("query: AND по токенам, фильтр по типу, лимит", () => {
    const hits = backend.query("КП клиент", { limit: 50 }) as import("@/lib/server/search").SearchHit[];
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.snippet.length > 0)).toBe(true);
    const tasks = backend.query("КП", { type: "task", limit: 50 }) as import("@/lib/server/search").SearchHit[];
    expect(tasks.every((h) => h.type === "task")).toBe(true);
    expect((backend.query("КП", { limit: 2 }) as import("@/lib/server/search").SearchHit[]).length).toBe(2);
    expect(backend.query("а", { limit: 5 }) as import("@/lib/server/search").SearchHit[]).toEqual([]); // токен <2 символов
  });

  it("вложение документа (base64 в снимке) индексируется содержимым; бинарный — только имя", () => {
    const withAtt: DbSnapshot = { ...SEED_DATA, DOCUMENTS: [{ id: "DOC-X", type: "invoice", number: "Счёт №X", client: "Клиент X", status: "pending", approver: "А", amount: null, items: [], attachment: { name: "spec.txt", size: 5, mime: "text/plain", data: Buffer.from("тут вентиляция-цех-7", "utf8").toString("base64") } }] };
    const mem = createMemoryBackend();
    mem.replaceAll(collectDocs(withAtt));
    const hits = mem.query("вентиляция", { limit: 10 }) as import("@/lib/server/search").SearchHit[];
    expect(hits.some((h) => h.type === "document" && h.refId === "DOC-X")).toBe(true);
    const bin: DbSnapshot = { ...SEED_DATA, DOCUMENTS: [{ id: "DOC-B", type: "act", number: "Акт №B", client: "Клиент B", status: "pending", approver: "А", amount: null, items: [], attachment: { name: "scan.pdf", size: 5, mime: "application/pdf", data: Buffer.from("%PDF").toString("base64") } }] };
    mem.replaceAll(collectDocs(bin));
    expect(mem.query("PDF-бинарь", { limit: 5 }) as import("@/lib/server/search").SearchHit[]).toEqual([]); // содержимое бинарного не индексируется
    const byName = mem.query("scan", { type: "document", limit: 5 }) as import("@/lib/server/search").SearchHit[];
    expect(byName.some((h) => h.refId === "DOC-B")).toBe(true); // имя файла — да
  });

  it("parseDbSnapshot: битая строка → null, не-объект → null", () => {
    expect(parseDbSnapshot("{")).toBeNull();
    expect(parseDbSnapshot("[]")).toBeNull();
    expect(parseDbSnapshot(JSON.stringify(SEED_DATA))).not.toBeNull();
  });
});

describe("FTS5-бэкенд SQLite-драйвера (этап 26)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-fts-"));

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("драйвер отдаёт FTS-бэкенд; префиксный поиск по-русски; replaceAll очищает прежние строки", () => {
    const driver = createSqliteDriver(dir);
    const fts: SearchBackend | null = driver.search();
    expect(fts?.kind).toBe("sqlite-fts");
    fts!.replaceAll(collectDocs(SEED_DATA));
    
    const hits = fts!.query("клиен", { limit: 50 }) as import("@/lib/server/search").SearchHit[]; // префикс: «клиен» находит «Клиент» (unicode61, токен с *)
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => h.type === "lead")).toBe(true);
    expect(hits.every((h) => typeof h.refId === "string")).toBe(true);
    // Фильтр по типу
    const onlyTasks = fts!.query("клиен", { type: "task", limit: 50 }) as import("@/lib/server/search").SearchHit[];
    expect(onlyTasks.every((h) => h.type === "task")).toBe(true);
    // Пустая замена → пустой результат
    fts!.replaceAll([]);
    expect(fts!.query("демо", { limit: 10 }) as import("@/lib/server/search").SearchHit[]).toEqual([]);
    driver.close();
  });

  it("два вложения с одинаковым именем в одном диалоге: ключи уникализируются со склейкой тел, перестройка FTS не падает", () => {
    const raw = {
      ...SEED_DATA,
      CONVERSATIONS: [
        {
          id: "conv-dup",
          mode: "ai",
          contactName: "Дубль Клиент",
          agentId: "ag-sales",
          messages: [
            { from: "client", text: "первое сообщение", time: "10:00", attachments: [{ name: "фото.png", mime: "text/plain", size: 13, data: Buffer.from("тариф-первый", "utf8").toString("base64") }] },
            { from: "client", text: "второе сообщение", time: "10:05", attachments: [{ name: "фото.png", mime: "text/plain", size: 13, data: Buffer.from("тариф-второй", "utf8").toString("base64") }] }
          ],
          updatedAt: "10:05"
        }
      ]
    };
    const dup = parseDbSnapshot(JSON.stringify(raw))!;
    const docs = collectDocs(dup);
    const keys = docs.filter((d) => d.type === "attachment").map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length); // дубликата ключа нет — INSERT не уронит транзакцию
    const att = docs.find((d) => d.type === "attachment")!;
    expect(att.body).toContain("тариф-первый");
    expect(att.body).toContain("тариф-второй"); // тела склеены — содержимое обоих файлов в индексе
    const driver = createSqliteDriver(dir);
    const fts = driver.search()!;
    fts.replaceAll(docs);
    const hits = fts.query("тариф", { type: "attachment", limit: 10 }) as import("@/lib/server/search").SearchHit[];
    expect(hits.length).toBe(1);
    expect(hits[0].snippet).toContain("[[тариф]]");
    driver.close();
  });

  it("ftsSchema идемпотентна: повторный exec не падает", () => {
    const driver = createSqliteDriver(dir);
    expect(() => driver.close()).not.toThrow();
  });

  it("файловый драйвер отдаёт memory-бэкенд", () => {
    const driver = createFileDriver(dir + "-file");
    expect(driver.search()?.kind).toBe("memory");
    driver.close();
  });
});

describe("маршрут /api/search (этап 26)", () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "aiws-srch-")), "data");

  beforeEach(async () => {
    process.env.AIWS_DATA_DIR = dir;
    process.env.AIWS_DB_DRIVER = "file";
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
    await getServerStore().api.data.loadDemo();
    vi.restoreAllMocks();
  });

  it("короткий запрос — честный []", async () => {
    const res = await searchGet(new Request("http://x/api/search?q=%D0%B0"));
    const body = (await res.json()) as { results: unknown[] };
    expect(res.status).toBe(200);
    expect(body.results).toEqual([]);
  });

  it("неизвестный type — честная 400; валидный запрос по сиду находит лида и диалог", async () => {
    const bad = await searchGet(new Request("http://x/api/search?q=%D0%B4%D0%B5%D0%BC%D0%BE&type=notes"));
    expect(bad.status).toBe(400);
    const ok = await searchGet(new Request("http://x/api/search?q=%D0%9A%D0%BB%D0%B8%D0%B5%D0%BD%D1%82%20%D0%90"));
    const body = (await ok.json()) as { results: { type: string; title: string }[] };
    expect(ok.status).toBe(200);
    expect(body.results.some((r) => r.type === "lead")).toBe(true);
  });

  it("sync после мутации (debounce 150 мс): новая задача находится поиском", async () => {
    await getServerStore().api.tasks.create({ id: "tk-fts-x", title: "Квартальный отчёт по тарифам", done: false, priority: "med", due: null, assignee: null, tag: null });
    await new Promise((r) => setTimeout(r, 300));
    const res = await searchGet(new Request("http://x/api/search?q=%D0%BA%D0%B2%D0%B0%D1%80%D1%82%D0%B0%D0%BB%D1%8C%D0%BD%D1%8B%D0%B9&type=task"));
    const body = (await res.json()) as { results: { refId: string }[] };
    expect(body.results.some((r) => r.refId === "tk-fts-x")).toBe(true);
  });
});

describe("AI-саммари документа (этап 26)", () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "aiws-dsum-")), "data");

  beforeEach(async () => {
    process.env.AIWS_DATA_DIR = dir;
    process.env.AIWS_DB_DRIVER = "file";
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
    await getServerStore().api.data.loadDemo();
    vi.restoreAllMocks();
  });

  it("extractAttachmentText: текстовый файл читается (обрезка >3200), бинарный — честная пометка", () => {
    const text = extractAttachmentText("spec.md", "text/markdown", Buffer.from("Прайс лист:\n- тариф базовый — 1000 руб\n", "utf8"));
    expect(text).toContain("тариф базовый");
    const long = extractAttachmentText("a.txt", "text/plain", Buffer.from("х".repeat(4000), "utf8"));
    expect(long).toContain("текст обрезан");
    const bin = extractAttachmentText("scan.pdf", "application/pdf", Buffer.from("%PDF"));
    expect(bin).toContain("Текст не извлечён");
    expect(bin).toContain("scan.pdf");
  });

  it("POST /api/ai/doc-summary: нет docId → 400; неизвестный → 404; существующий — саммари с честной пометкой scripted", async () => {
    const noId = await docSummaryPost(new Request("http://x/api/ai/doc-summary", { method: "POST", body: JSON.stringify({}) }));
    expect(noId.status).toBe(400);
    const missing = await docSummaryPost(new Request("http://x/api/ai/doc-summary", { method: "POST", body: JSON.stringify({ docId: "DOC-nope" }) }));
    expect(missing.status).toBe(404);
    const doc = (await getServerStore().api.documents.list())[0];
    const res = await docSummaryPost(new Request("http://x/api/ai/doc-summary", { method: "POST", body: JSON.stringify({ docId: doc.id }) }));
    // Этап 31: без блока ai саммари не подменяется демо-ответом — честная ошибка «в разработке»
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "unavailable", message: expect.stringContaining("в разработке") });
    const updated = await getServerStore().api.documents.get(doc.id);
    expect(updated?.summary?.length ?? 0).toBe(0);
  });
});
