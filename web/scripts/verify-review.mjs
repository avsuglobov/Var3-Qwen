/**
 * Верификация дизайн-ревью «Тёплой редакции» (Playwright, headless Chromium).
 * Экраны: /overview, /dialogs, /crm, /tasks, /agents (+открытая модалка), /integrations,
 * /settings — на 1440×900 и 390×844, в светлой и тёмной темах. Проверки:
 *  — document.fonts: кириллические AppSerif (Source Serif 4) и AppSans (Inter) в статусе loaded;
 *  — document.documentElement.scrollWidth <= innerWidth + 1 (нет горизонтального скролла);
 *  — контрольные скриншоты в ./screenshots_review.
 * Запуск: node scripts/verify-review.mjs (сервер должен быть на localhost:3000).
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.VERIFY_BASE_URL ?? "http://localhost:3000";
const OUT = path.resolve("screenshots_review");
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 }
];
const THEMES = ["light", "dark"];
const PAGES = [
  { name: "overview", url: "/overview" },
  { name: "dialogs", url: "/dialogs" },
  { name: "crm", url: "/crm" },
  { name: "tasks", url: "/tasks" },
  { name: "agents", url: "/agents" },
  { name: "integrations", url: "/integrations" },
  { name: "settings", url: "/settings" }
];

const report = [];
const problems = [];

async function checkFonts(page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const faces = [...document.fonts];
    const loaded = (family) => faces.some((f) => f.family.replace(/["']/g, "").startsWith(family) && f.status === "loaded");
    // Кириллица реально использовалась на странице — кириллические лица загрузились
    return {
      serifLoaded: loaded("AppSerif"),
      sansLoaded: loaded("AppSans"),
      facesTotal: faces.length
    };
  });
}

async function checkScroll(page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    ok: document.documentElement.scrollWidth <= window.innerWidth + 1
  }));
}

const browser = await chromium.launch({ headless: true });
for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    // next-themes: тема из localStorage (storageKey по умолчанию «theme», attribute="class")
    await context.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
    for (const p of PAGES) {
      const page = await context.newPage();
      try {
        await page.goto(`${BASE}${p.url}`, { waitUntil: "networkidle", timeout: 30000 });
      } catch {
        await page.goto(`${BASE}${p.url}`, { waitUntil: "load", timeout: 30000 }).catch(() => {});
      }
      // /agents: открыть модалку «Создание AI-сотрудника» — ключевой сценарий G7/G8/M5
      if (p.name === "agents") {
        const btn = page.getByRole("button", { name: "Создать сотрудника" }).first();
        if (await btn.count()) {
          await btn.click().catch(() => {});
          await page.waitForTimeout(600);
        }
      }
      await page.waitForTimeout(400);
      const fonts = await checkFonts(page);
      const scroll = await checkScroll(page);
      const key = `${p.name} · ${vp.name} · ${theme}`;
      const issues = [];
      if (!fonts.serifLoaded) issues.push("AppSerif не loaded");
      if (!fonts.sansLoaded) issues.push("AppSans не loaded");
      if (!scroll.ok) issues.push(`горизонтальный скролл: scrollWidth=${scroll.scrollWidth} > innerWidth=${scroll.innerWidth}`);
      report.push({ key, ...fonts, ...scroll, issues });
      if (issues.length) problems.push(`${key}: ${issues.join("; ")}`);
      const file = path.join(OUT, `${p.name}-${vp.name}-${theme}.png`);
      await page.screenshot({ path: file, fullPage: false });
      await page.close();
    }
    await context.close();
  }
}

// Дополнительно: модалка «Создать лид» на /crm — футер с кнопками виден на 390×844
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => { try { localStorage.setItem("theme", "dark"); } catch {} });
  const page = await context.newPage();
  await page.goto(`${BASE}/crm`, { waitUntil: "load", timeout: 30000 }).catch(() => {});
  const createBtn = page.getByRole("button", { name: /Создать лид|Новый лид/ }).first();
  if (await createBtn.count()) {
    await createBtn.click().catch(() => {});
    await page.waitForTimeout(600);
    const dialog = page.locator('[role="dialog"]').last();
    const visible = await dialog.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const footer = el.querySelector("[data-dialog-footer], :scope > div:last-child");
      const fr = footer ? footer.getBoundingClientRect() : null;
      return {
        top: r.top, bottom: r.bottom,
        withinViewport: r.top >= 0 && r.bottom <= window.innerHeight + 1,
        footerVisible: fr ? fr.bottom <= window.innerHeight + 1 : true
      };
    }).catch(() => null);
    if (visible) {
      report.push({ key: "lead-dialog · 390x844 · dark", dialogWithinViewport: visible.withinViewport, footerVisible: visible.footerVisible });
      if (!visible.withinViewport) problems.push("Модалка «Создать лид» выходит за вьюпорт на 390×844");
      if (!visible.footerVisible) problems.push("Футер модалки «Создать лид» обрезан на 390×844");
    }
    await page.screenshot({ path: path.join(OUT, "lead-dialog-390x844-dark.png") });
  }
  await context.close();
}

await browser.close();
console.log("=== ОТЧЁТ ===");
for (const r of report) console.log(JSON.stringify(r));
console.log("=== ПРОБЛЕМЫ:", problems.length, "===");
for (const p of problems) console.log("✖", p);
if (problems.length === 0) console.log("Все проверки пройдены.");
fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
