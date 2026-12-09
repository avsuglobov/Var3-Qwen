/* shot-stage12.mjs — снимки «после» правок приёмки этапа 12: закрытая шапка + три оверлея
   (меню профиля из аватара «A», поповер состояния каналов, меню колокольчика) + разделы из
   пункта 12 задания (Каналы и интеграции, CRM, Задачи, Обучение, Аналитика, Диалоги,
   Настройки) × light/dark × 1440/390 → docs/redesign/shot-after/. Плюс скрины п.8
   (фокус после клика — без рамки; клавиатурный :focus-visible — рамка) и вывод
   document.fonts (family/status/unicodeRange) для п.9.
   Запуск: npm run build && node scripts/shot-stage12.mjs  (или BASE_URL — свой сервер). */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = process.env.PORT || "3105";
const BASE = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;
const mod = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const chromium = mod.chromium ?? mod.default?.chromium;
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/redesign/shot-after");
mkdirSync(OUT, { recursive: true });

const PAGES = [
  { name: "header", route: "/overview", marker: "[data-testid=journal]" },
  { name: "integrations", route: "/integrations", marker: "[data-testid=integrations-grid]" },
  { name: "crm", route: "/crm", marker: "[data-testid=crm-kanban], main [role=alert]" },
  { name: "tasks", route: "/tasks", marker: "[data-testid=tasks-list], main [role=alert]" },
  { name: "training", route: "/training", marker: "[data-testid=training-progress], main [role=alert]" },
  { name: "analytics", route: "/analytics", marker: "[data-testid=analytics-kpi-quality], main [role=alert]" },
  { name: "dialogs", route: "/dialogs", marker: "[data-testid=inbox-pane-list]" },
  { name: "settings", route: "/settings", marker: "[data-testid=settings-tab-profile]" }
];
const THEMES = ["light", "dark"];
const WIDTHS = [1440, 390];

let server = null;
async function waitReady() {
  for (let i = 0; i < 120; i++) { try { if ((await fetch(BASE + "/overview")).ok) return; } catch { /* ждём */ } await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("сервер не поднялся: " + BASE);
}

async function main() {
  if (!process.env.BASE_URL) {
    server = spawn(process.execPath, [createRequire(import.meta.url).resolve("next/dist/bin/next"), "start", "-p", PORT], { stdio: "ignore", env: { ...process.env, AIWS_DEBUG: "1", AIWS_REQUIRE_SETUP_CODE: "0", NEXT_TELEMETRY_DISABLED: "1" } });
  }
  await waitReady();
  const demo = await fetch(BASE + "/api/data/demo", { method: "POST" });
  if (!demo.ok) throw new Error("api/data/demo → " + demo.status);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: process.env.CHROMIUM_ARGS ? process.env.CHROMIUM_ARGS.split(" ") : ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const problems = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/Failed to load resource.*status of (503|422|401|403)/.test(m.text())) problems.push(m.type() + ": " + m.text().slice(0, 200)); });
  page.on("pageerror", (e) => problems.push("pageerror: " + String(e).slice(0, 200)));

  await page.goto(BASE + "/overview", { waitUntil: "networkidle" });
  let count = 0;
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.evaluate((t) => { localStorage.setItem("aiws-theme", t); }, theme);
      // 1) закрытая шапка + разделы из п.12
      for (const { name, route, marker } of PAGES) {
        await page.goto(BASE + route, { waitUntil: "networkidle" });
        await page.waitForSelector(marker, { timeout: 20000 });
        await page.waitForTimeout(800);
        await page.screenshot({ path: path.join(OUT, `${name}-${theme}-${width}.png`), fullPage: false });
        count++;
      }
      // 2) оверлеи шапки — по одному (п.1.6/п.12)
      await page.goto(BASE + "/overview", { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      await page.locator("[data-testid=topbar-avatar]").click();
      await page.locator("[data-testid=nav-personal-help]").waitFor({ state: "visible", timeout: 5000 });
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `header-profile-menu-${theme}-${width}.png`) });
      count++;
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      await page.locator("[data-testid=channels-dot]").click();
      await page.locator("[data-testid=channels-panel]").waitFor({ state: "visible", timeout: 5000 });
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `header-channels-${theme}-${width}.png`) });
      count++;
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      await page.locator("[data-testid=bell-button]").click();
      await page.locator("[data-testid=bell-panel]").waitFor({ state: "visible", timeout: 5000 });
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `header-bell-${theme}-${width}.png`) });
      count++;
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      // 3) п.8 (только тёмная, 1440): фокус после клика без рамки; Tab — рамка :focus-visible
      if (theme === "dark" && width === 1440) {
        // п.8: после КЛИКА мышью (открытие личного меню) — рамки фокуса нигде нет.
        // Клик вне меню под modal-слоем Radix не доставляется (body pointer-events:none,
        // фон inert) — это и есть состояние «сразу после мышиного клика», снимаем его.
        await page.locator("[data-testid=nav-avatar-menu]").click();
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(OUT, `focus-after-click-${theme}-1440.png`) });
        count++;
        // клавиатурный фокус: Shift+Tab до «Администратор» (последний интерактивный элемент сайдбара)
        for (let i = 0; i < 60; i++) {
          await page.keyboard.press("Shift+Tab");
          const onProfile = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") === "nav-avatar-menu");
          if (onProfile) break;
        }
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(OUT, `focus-visible-keyboard-${theme}-1440.png`) });
        count++;
      }
    }
  }
  // 4) п.9: вывод document.fonts из production-сборки
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const fontList = await page.evaluate(() =>
    [...document.fonts].map((f) => `${f.family} [${f.status}] weight ${f.weight} ${f.unicodeRange}`).join("\n")
  );
  const cyrCheck = await page.evaluate(() => ({
    serif: document.fonts.check("20px AppSerif", "Заголовок"),
    sans: document.fonts.check("14px AppSans", "Требует человека"),
    mono: document.fonts.check("12px AppMono", "ID")
  }));
  await browser.close();
  writeFileSync(path.join(OUT, "fonts-loaded.txt"), fontList + "\n\ndocument.fonts.check кириллицы: " + JSON.stringify(cyrCheck) + "\n");
  if (problems.length) {
    console.error("Ошибки консоли браузера при съёмке:\n" + problems.slice(0, 5).join("\n"));
    process.exit(1);
  }
  console.log(`shot-stage12: ${count} снимков + fonts-loaded.txt (${JSON.stringify(cyrCheck)}), без ошибок консоли`);
}
try { await main(); } catch (e) { console.error("сбой:", e); process.exitCode = 1; } finally { server?.kill(); }
