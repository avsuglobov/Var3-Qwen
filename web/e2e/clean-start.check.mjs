/* clean-start.check.mjs — этап 31 «Чистый старт»: на пустой базе (POST /api/data/reset) разделы
   пустые, плашки «Демо» нет, никаких автодемо-записей; демо-режим включается только явной
   кнопкой «Загрузить демо-данные» (флаг demoMode в профиле, признак в личном меню аватара);
   активность за неделю считается из дат сообщений диалогов; /api/ai/reply без провайдера —
   честная 503 «в разработке».
   Запуск: npm run build && npm run e2e:clean-start  (сервер `next start` поднимается скриптом;
   BASE_URL — чтобы использовать свой; AIWS_DB_DRIVER=file задаётся здесь для изоляции данных). */
import { spawn } from "node:child_process";
import { apiItems, stopServer } from "./lib/harness.mjs";
import { prepareStandaloneAssets } from "./lib/standalone.mjs";

const PORT = process.env.PORT || "3101";
const BASE = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;
const mod = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const chromium = mod.chromium ?? mod.default?.chromium;

const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log((ok ? "  ok   " : "  FAIL ") + name + (!ok && extra ? " — " + extra : "")); };

let server = null;
async function waitReady() {
  for (let i = 0; i < 120; i++) { try { const r = await fetch(BASE + "/api/health"); if (r.ok) return; } catch { /* ждём */ } await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("сервер не поднялся: " + BASE);
}

async function main() {
  if (process.env.AIWS_E2E_LOCAL_ONLY === "1" && process.env.BASE_URL) throw new Error("BASE_URL is forbidden for isolated E2E fixtures.");
  if (!process.env.BASE_URL) {
    const serverPath = prepareStandaloneAssets();
    server = spawn(process.execPath, [serverPath], { detached: process.platform !== "win32", stdio: "ignore", env: { ...process.env, PORT: String(PORT), HOSTNAME: "127.0.0.1", AIWS_DB_DRIVER: "file", AIWS_DATA_DIR: process.env.AIWS_DATA_DIR || ".data-clean-start", AIWS_ALLOW_OPEN_MODE: "1", AIWS_MASTER_KEY: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", NEXT_TELEMETRY_DISABLED: "1" } });
  }
  await waitReady();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.CHROMIUM_ARGS ? process.env.CHROMIUM_ARGS.split(" ") : ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const go = async (route) => { await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" }); };
  const text = async (sel) => await page.locator(sel).innerText().catch(() => "");

  try {
    // ---------- 1) чистый старт: пустая база
    await fetch(BASE + "/api/data/reset", { method: "POST" });
    await go("overview");
    check("обзор: плашки «Демо» в шапке нет на чистом старте", !(await text("main header")).includes("Демо"));
    const cleanActivity = await (await fetch(BASE + "/api/reference/activity")).json();
    check("активность: пустая неделя из реальных диалогов (все нули, 7 дней)", cleanActivity.length === 7 && cleanActivity.every((p) => p.ai === 0 && p.human === 0));
    await go("crm");
    check("CRM: пустая воронка на чистом старте", (await page.locator("[data-testid=lead-card]").count()) === 0);
    await go("dialogs");
    check("диалоги: список пуст на чистом старте", (await page.locator("[data-testid=chat-item]").count()) === 0);
    await go("agents");
    check("сотрудники: пустое состояние «Создайте первого»", (await page.locator("[data-testid=agent-card]").count()) === 0 && /Создайте первого/.test(await text("main")));
    await go("supply");
    check("снабжение: записи в коллекции, на чистом старте пусто", (await (await fetch(BASE + "/api/reference/supply-requests")).json()).length === 0);
    const cleanProfile = await (await fetch(BASE + "/api/company-profile")).json();
    check("профиль: имя пустое, demoMode выключен", cleanProfile.name === "" && cleanProfile.demoMode !== true);

    // ---------- 2) демо-режим: явная кнопка в «Настройках»
    await go("settings");
    await page.locator("[data-testid=settings-tab-data]").click();
    await page.locator("[data-testid=settings-demo]").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=settings-data-feedback]")?.textContent?.includes("Демо-данные загружены"), { timeout: 8000 });
    check("настройки: «Загрузить демо-данные» — подтверждение в фидбеке", true);
    const demoProfile = await (await fetch(BASE + "/api/company-profile")).json();
    check("профиль: демо-данные с флагом demoMode, без слова «Демо» в имени", demoProfile.demoMode === true && demoProfile.name === "Наша компания");
    const leads = await apiItems("leads", BASE);
    check("лиды: 6 демо-лидов, имена без префикса «Демо-»", leads.length === 6 && leads.every((l) => !l.name.includes("Демо")));
    const offers = await (await fetch(BASE + "/api/reference/supply-offers")).json();
    check("снабжение: предложения из коллекции снимка, у каждого id", offers.length === 3 && offers.every((o) => typeof o.id === "string"));
    const convs = await apiItems("conversations", BASE);
    check("диалоги: сообщения с датами последней недели (для графика)", convs.every((c) => c.messages.every((m) => !m.date || /^\d{4}-\d{2}-\d{2}$/.test(m.date))));
    await go("overview");
    // правка приёмки 2.8: плашки «Демо» в шапке нет — признак демо-режима в личном меню аватара
    await page.locator("[data-testid=nav-avatar-menu]").click();
    const demoMenuBadge = (await page.locator("[data-testid=nav-demo-badge]").count()) === 1;
    await page.keyboard.press("Escape");
    check("обзор: признак демо-режима в личном меню аватара, плашки в шапке нет (правка 2.8)", demoMenuBadge && !(await text("main header")).includes("Демо"));
    await go("crm");
    await page.locator("[data-testid=crm-view-switch][data-view=kanban]").click();
    await page.waitForSelector("[data-testid=crm-kanban-card]");
    check("CRM: канбан заполнен демо-лидами (4 в воронке «Продажи»)", (await page.locator("[data-testid=crm-kanban-card]").count()) === 4);
    const demoActivity = await (await fetch(BASE + "/api/reference/activity")).json();
    check("активность: в демо-режиме считается из дат сообщений (не нули)", demoActivity.reduce((s, p) => s + p.ai + p.human, 0) > 0);
    await go("supply");
    check("снабжение: демо-запросы из коллекции снимка (SR-55)", (await page.locator("[data-testid=supply-request][data-request=SR-55]").count()) === 1);

    // ---------- 3) сброс возвращает чистый старт
    await fetch(BASE + "/api/data/reset", { method: "POST" });
    check("сброс: снова пустая база", (await apiItems("leads", BASE)).length === 0 && (await (await fetch(BASE + "/api/company-profile")).json()).demoMode !== true);

    // ---------- 4) AI без провайдера — честная 503 «в разработке»
    const rep = await fetch(BASE + "/api/ai/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ scope: "boss", message: "какая цена тарифа?" }) });
    const repBody = await rep.json();
    check("AI: /api/ai/reply без провайдера — 503 ai_not_configured", rep.status === 503 && repBody.code === "unavailable" && repBody.detail === "ai_not_configured");
  } finally {
    await browser.close();
    stopServer(server);
    // next start перезапускается воркером «next-server»: даём SIGTERM дойти, чтобы порт освободился для следующего набора
    await new Promise((r) => setTimeout(r, 700));
  }
  const ok = results.every((r) => r.ok);
  console.log(ok ? `\nclean-start: все проверки пройдены (${results.length})` : "\nclean-start: есть провалы");
  process.exit(ok ? 0 : 1);
}

await main();
