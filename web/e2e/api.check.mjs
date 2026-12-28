/* api.check.mjs — проверки REST-слоя (этап 4): контракт маршрутов app/api против хранилища на сервере.
   Без браузера: чистый fetch. Покрывает CRUD, batch, complete, справочники, экспорт/импорт/сброс,
   панель сбоев /api/debug (503, задержка, битый файл с восстановлением демо-данных) и переживание
   перезапуска сервера (данные живут в .data/db.json, а не в браузере).
   Запуск: npm run build && node e2e/api.check.mjs */
import { apiItems, apiProfile, apiReset, importSnapshot, reporter, setFaults, startServer, waitReady , stopServer } from "./lib/harness.mjs";

const { check, done } = reporter();
const BASE = process.env.BASE_URL || `http://127.0.0.1:${process.env.PORT || "3101"}`;

import { rmSync } from "node:fs";
const j = async (res) => ({ status: res.status, body: await res.text().then((t) => (t ? JSON.parse(t) : null)) });
const post = (path, body) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
const put = (path, body) => fetch(BASE + path, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const del = (path) => fetch(BASE + path, { method: "DELETE" });

async function main() {
  const server = await startServer();
  let code = 1;
  try {
    await waitReady("/api/collections/leads");
    await apiReset();
    const seedLeads = await apiItems("leads");

    // ---------- чтение коллекций
    check("GET коллекции: 200, массив демо-лидов", (await j(await fetch(BASE + "/api/collections/leads"))).status === 200 && Array.isArray(seedLeads) && seedLeads.length === 6);
    check("неизвестная коллекция: 404 not_found", (await j(await fetch(BASE + "/api/collections/nope"))).body.code === "not_found");
    check("GET записи: 200; отсутствующей — 404", (await j(await fetch(`${BASE}/api/collections/leads/${seedLeads[0].id}`))).status === 200 && (await j(await fetch(BASE + "/api/collections/leads/LD-9999"))).status === 404);

    // ---------- CRUD
    const lead = { ...seedLeads[0], id: "LD-8001", name: "REST-лид" };
    const created = await j(await post("/api/collections/leads", lead));
    check("POST: 201 и запись в списке", created.status === 201 && (await apiItems("leads")).some((l) => l.id === "LD-8001"));
    check("повторный POST того же id: 409 duplicate", (await j(await post("/api/collections/leads", lead))).body.code === "duplicate");
    const patched = await j(await put("/api/collections/leads/LD-8001", { name: "REST-лид правка" }));
    check("PUT: 200, имя обновлено", patched.status === 200 && patched.body.name === "REST-лид правка");
    check("PUT битым патчем: 400 validation", (await j(await put("/api/collections/leads/LD-8001", { channel: "hacked" }))).body.code === "validation");
    check("DELETE: 204, затем 404", (await del("/api/collections/leads/LD-8001")).status === 204 && (await j(await fetch(BASE + "/api/collections/leads/LD-8001"))).status === 404);

    // ---------- batch (импорт базы)
    const batch = await j(await post("/api/collections/leads/batch", { items: [{ ...seedLeads[0], id: "LD-8100", name: "Импорт 1" }, { ...seedLeads[1], id: "LD-8101", name: "Импорт 2" }] }));
    check("batch: 201, оба лида созданы одним запросом", batch.status === 201 && (await apiItems("leads")).filter((l) => l.id.startsWith("LD-81")).length === 2);
    check("batch не для лидов: 400", (await j(await post("/api/collections/agents/batch", { items: [] }))).body.code === "validation");
    check("batch без массива items: 400", (await j(await post("/api/collections/leads/batch", { leads: [] }))).body.code === "validation");
    await apiReset();

    // ---------- завершение курса
    const cert = await j(await post("/api/collections/courses/crs-1/complete", { name: "Иван Иванов", score: 0.95 }));
    check("complete: 201, сертификат cert-2 с оценкой", cert.status === 201 && cert.body.id === "cert-2" && cert.body.score === 0.95);
    check("курс crs-1 после complete: «Завершён»", (await apiItems("courses")).find((c) => c.id === "crs-1")?.status === "Завершён");
    check("complete несуществующего курса: 404", (await j(await post("/api/collections/courses/crs-99/complete", { name: "Иван", score: 1 }))).status === 404);
    await apiReset();

    // ---------- профиль и справочники
    check("company-profile GET: объект с name", typeof (await apiProfile()).name === "string");
    check("company-profile PUT: патч применяется", (await j(await put("/api/company-profile", { about: "Новое описание" }))).status === 200 && (await apiProfile()).about === "Новое описание");
    const channels = await j(await fetch(BASE + "/api/reference/channels"));
    const quizzes = await j(await fetch(BASE + "/api/reference/quizzes"));
    check("справочники: channels массив, quizzes {pass, quizzes}", channels.status === 200 && Array.isArray(channels.body) && quizzes.status === 200 && typeof quizzes.body.pass === "number" && typeof quizzes.body.quizzes === "object");
    check("неизвестный справочник: 404", (await j(await fetch(BASE + "/api/reference/nope"))).status === 404);

    // ---------- экспорт / импорт / сброс
    const snap = await (await fetch(BASE + "/api/data/export")).text();
    check("export: снимок version:1 с коллекциями", JSON.parse(snap).version === 1 && Array.isArray(JSON.parse(snap).LEADS));
    const imp = await j(await post("/api/data/import", JSON.stringify({ version: 1, LEADS: [], NOTIFICATIONS: [] })));
    check("import: перечисленные коллекции заменены, отчёт {imported, dropped}", imp.status === 200 && imp.body.imported.length === 2 && imp.body.dropped === 0 && (await apiItems("leads")).length === 0);
    check("import битого JSON: 422 invalid_import", (await j(await post("/api/data/import", "{nope"))).body.code === "invalid_import");
    await apiReset();
    check("reset: демо-лиды возвращаются", (await apiItems("leads")).length === 6);

    // ---------- панель сбоев: настоящие сетевые состояния
    check("debug GET: сбои выключены", (await j(await fetch(BASE + "/api/debug"))).body.fail === false);
    await setFaults({ fail: true });
    check("fail: коллекции отвечают 503 unavailable", (await j(await fetch(BASE + "/api/collections/leads"))).body.code === "unavailable" && (await j(await fetch(BASE + "/api/collections/leads"))).status === 503);
    check("fail: справочники и профиль тоже 503", (await j(await fetch(BASE + "/api/reference/stages"))).status === 503 && (await j(await fetch(BASE + "/api/company-profile"))).status === 503);
    await setFaults({ fail: false, latencyMs: 600 });
    const slowStarted = Date.now();
    await fetch(BASE + "/api/collections/leads");
    const slowMs = Date.now() - slowStarted;
    await setFaults({ latencyMs: 0 });
    const quickStarted = Date.now();
    await fetch(BASE + "/api/collections/leads");
    check(`fail выключен, задержка сервера видна в ответе (${slowMs} мс, затем быстро)`, slowMs >= 550 && Date.now() - quickStarted < 400);

    // ---------- битый файл хранилища: приложение откатывается к чистому старту (этап 31), а не падает
    await setFaults({ corrupt: true });
    check("corrupt: следующий запрос отдаёт пустую базу вместо ошибки (чистый старт, этап 31)", (await apiItems("leads")).length === 0);
    check("corrupt: файл вылечен записанным снимком", (await j(await fetch(BASE + "/api/data/export"))).status === 200 && Array.isArray(JSON.parse(await (await fetch(BASE + "/api/data/export")).text()).LEADS));
    await apiReset();

    // ---------- этап 34: входящие вебхуки — контракт /api/hooks и публичный /api/hook/<id>
    try { rmSync((process.env.AIWS_DATA_DIR ?? ".data") + "/secrets.json"); } catch { /* файла нет */ }
    check("секреты очищены: outbound не настроен", (await j(await fetch(BASE + "/api/outbound"))).body.configured === false);
    const hookCreated = await j(await post("/api/hooks", { name: "Заявки API" }));
    const hook = hookCreated.body;
    check("POST /api/hooks: 201, id hook-…, секрет whk_… (только в ответе создания)", hookCreated.status === 201 && /^hook-[0-9a-f]+$/.test(hook.id) && /^whk_[0-9a-f]{32}$/.test(hook.secret));
    check("GET /api/hooks: маска вместо секрета", !hook.secret.includes((await j(await fetch(BASE + "/api/hooks"))).body.hooks[0].secret) && (await j(await fetch(BASE + "/api/hooks"))).body.hooks[0].secretMasked === "••••" + hook.secret.slice(-4));
    check("POST пустого имени: 400", (await j(await post("/api/hooks", { name: "" }))).status === 400);
    const recv = (body, secret) => fetch(`${BASE}/api/hook/${hook.id}`, { method: "POST", headers: { "content-type": "application/json", ...(secret ? { "x-webhook-secret": secret } : {}) }, body });
    // File/SQLite adapters intentionally do not register durable public-route Tenant–Workspace mappings.
    // The public hook route must therefore fail closed before parsing payload or checking secrets; handler
    // signature semantics are covered by hooks.test.ts, while PostgreSQL tenancy tests cover route mapping.
    check("isolated file driver: public hook endpoint fails closed (404) for absent, wrong and valid secrets", (await recv("{}", null)).status === 404 && (await recv("{}", "whk_bad")).status === 404 && (await recv('{"name":"Лид из вебхука","from":"Лендинг"}', hook.secret)).status === 404);
    check("isolated file driver: non-JSON and unknown hook ids both fail closed with 404", (await recv("не-json", hook.secret)).status === 404 && (await fetch(`${BASE}/api/hook/hook-нет`, { method: "POST", body: "{}" })).status === 404);
    {
      const notes = (await j(await fetch(BASE + "/api/collections/notifications"))).body;
      const received = notes.filter((n) => n.type === "hook.received");
      check("isolated file driver: no hook.received event without durable route mapping", received.length === 0);
    }
    check("PATCH: включить/выключить; file driver remains fail-closed", (await j(await fetch(`${BASE}/api/hooks/${hook.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled: false }) }))).status === 200 && (await recv("{}", hook.secret)).status === 404);
    check("DELETE: 200 и далее 404", (await j(await del(`/api/hooks/${hook.id}`))).status === 200 && (await j(await fetch(`${BASE}/api/hooks/${hook.id}`))).status === 404);

    // ---------- этап 34: выгрузка лидов наружу — контракт /api/outbound + локальный приёмник
    check("GET /api/outbound до настройки: configured=false", (await j(await fetch(BASE + "/api/outbound"))).body.configured === false);
    check("PUT неверный URL: 400; неверный интервал: 400", (await j(await put("/api/outbound", { url: "nope" }))).status === 400 && (await j(await put("/api/outbound", { url: "https://ok.example/h", intervalHours: 12 }))).status === 400);
    {
      const http = await import("node:http");
      const sinkBodies = [];
      const sink = http.createServer((rq, rs) => { let b = ""; rq.on("data", (c) => { b += c; }); rq.on("end", () => { sinkBodies.push({ secret: rq.headers["x-export-secret"] ?? null, body: JSON.parse(b) }); rs.writeHead(200); rs.end("{}"); }); });
      await new Promise((r) => sink.listen(0, "127.0.0.1", r));
      const sinkUrl = `http://127.0.0.1:${sink.address().port}/leads`;
      check("PUT приёмника: 200; GET показывает URL и маску секрета", (await j(await put("/api/outbound", { url: sinkUrl, secret: "secret-e2e", intervalHours: 24 }))).status === 200);
      const state = (await j(await fetch(BASE + "/api/outbound"))).body;
      check("GET: configured=true, url виден, секрет — маска, интервал 24", state.configured === true && state.url === sinkUrl && state.secretMasked === "••••-e2e" && state.intervalHours === 24);
      const sendRes = await j(await post("/api/outbound", { action: "send" }));
      const leads = await apiItems("leads");
      check("POST {action:send}: ok и честное число лидов", sendRes.status === 200 && sendRes.body.ok === true && sendRes.body.message === `Выгружено лидов: ${leads.length}`);
      await new Promise((r) => setTimeout(r, 300));
      check("приёмник получил X-Export-Secret и payload {sentAt, count, leads}", sinkBodies.length === 1 && sinkBodies[0].secret === "secret-e2e" && sinkBodies[0].body.count === leads.length && sinkBodies[0].body.leads.length === leads.length && /^\d{4}-\d{2}-\d{2}T/.test(sinkBodies[0].body.sentAt));
      const after = (await j(await fetch(BASE + "/api/outbound"))).body;
      check("GET после отправки: lastSentAt и lastCount записаны", typeof after.lastSentAt === "number" && after.lastCount === leads.length);
      sink.close();
    }

    // секреты наружу не уезжают в следующие наборы (выгрузка с интервалом не должна тикать вживую)
    try { rmSync((process.env.AIWS_DATA_DIR ?? ".data") + "/secrets.json"); } catch { /* файла нет */ }

    // ---------- переживание перезапуска сервера: данные в файле, а не в памяти браузера
    await post("/api/collections/leads", { ...seedLeads[0], id: "LD-8200", name: "Переживает перезапуск" });
    check("запись перед перезапуском создана", (await apiItems("leads")).some((l) => l.id === "LD-8200"));
    stopServer(server);
    await new Promise((r) => setTimeout(r, 1500));
    const second = await startServer();
    await waitReady("/api/collections/leads");
    check("после перезапуска сервера данные на месте (файл .data/db.json)", (await apiItems("leads")).some((l) => l.id === "LD-8200"));
    await apiReset();
    stopServer(second);

    code = done("api.check");
  } catch (e) {
    console.error("ошибка прогона:", e);
  } finally {
    if (server && server.exitCode === null) stopServer(server);
  }
  process.exit(code);
}

main();
