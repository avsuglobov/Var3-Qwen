/* shot-stage11.mjs — снимки «после» правок приёмки этапа 11 (пункты 1–8): все упомянутые
   экраны (Обзор, CRM, Задачи, AI-сотрудники, Каналы и интеграции, Диалоги, Аналитика,
   База знаний, Снабжение, Обучение, Настройки) × light/dark × 1440/390 →
   docs/redesign/shot-after/. Чистый прогон: демо-данные, без ошибок в консоли браузера
   (любая ошибка — падение с отчётом). Также печатает список загруженных шрифтов
   (document.fonts) — доказательство пункта 1 (кириллица из локальных woff2).
   Запуск: npm run build && node scripts/shot-stage11.mjs  (или BASE_URL — свой сервер). */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = process.env.PORT || "3104";
const BASE = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;
const mod = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const chromium = mod.chromium ?? mod.default?.chromium;
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/redesign/shot-after");
mkdirSync(OUT, { recursive: true });

const SHOTS = [
  { name: "overview", route: "/overview", marker: "[data-testid=journal]" },
  { name: "crm", route: "/crm", marker: "[data-testid=crm-kanban], main [role=alert]" },
  { name: "tasks", route: "/tasks", marker: "[data-testid=tasks-list], main [role=alert]" },
  { name: "agents", route: "/agents", marker: "[data-testid=agents-grid], [data-testid=agents-empty]" },
  { name: "integrations", route: "/integrations", marker: "[data-testid=integrations-grid]" },
  { name: "dialogs", route: "/dialogs", marker: "[data-testid=inbox-pane-list]" },
  { name: "analytics", route: "/analytics", marker: "[data-testid=analytics-kpi-quality], main [role=alert]" },
  { name: "storage", route: "/storage", marker: "[data-testid=storage-name], main [role=alert]" },
  { name: "supply", route: "/supply", marker: "[data-testid=supply-requests]" },
  { name: "training", route: "/training", marker: "[data-testid=training-progress], main [role=alert]" },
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
  let fontList = "";
  let count = 0;
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.evaluate((t) => { localStorage.setItem("aiws-theme", t); }, theme);
      for (const { name, route, marker } of SHOTS) {
        await page.goto(BASE + route, { waitUntil: "networkidle" });
        await page.waitForSelector(marker, { timeout: 20000 });
        await page.waitForTimeout(800); // схлопывание скелетонов, шрифты
        const file = path.join(OUT, `${name}-${theme}-${width}.png`);
        await page.screenshot({ path: file, fullPage: false });
        count++;
        if (theme === "light" && width === 1440 && name === "settings") {
          await page.evaluate(() => document.fonts.ready);
          fontList = await page.evaluate(() => [...document.fonts].map((f) => `${f.family} [${f.status}] ${f.weight} ${f.unicodeRange}`).join("\n"));
        }
      }
    }
  }
  await browser.close();
  if (fontList) writeFileSync(path.join(OUT, "fonts-loaded.txt"), fontList + "\n");
  if (problems.length) {
    console.error("Ошибки консоли браузера при съёмке:\n" + problems.slice(0, 5).join("\n"));
    process.exit(1);
  }
  console.log(`shot-stage11: ${count} снимков + fonts-loaded.txt, без ошибок консоли`);
}
try { await main(); } catch (e) { console.error("сбой:", e); process.exitCode = 1; } finally { server?.kill(); }
